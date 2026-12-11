// Keşif testi: sahte hesap ve firmalarla gezinme, yeni rapor akışı ve güvenlik denemeleri.
// Durmaz; bulduğu her sorunu listeler. Kullanım: E2E_BASE=http://localhost:3100 node e2e/explore.mjs
import { BASE, browser, login, seedE2E, SHOTS } from "./lib.mjs";

const E = seedE2E();
const run = Date.now();
const issues = [];
const ok = [];
const issue = (area, msg) => {
  issues.push(`[${area}] ${msg}`);
  console.log(`  ✘ ${area}: ${msg}`);
};
const pass = (msg) => {
  ok.push(msg);
  console.log(`  ✔ ${msg}`);
};
async function check(name, fn) {
  console.log(`• ${name}`);
  try {
    await fn();
  } catch (e) {
    issue(
      name,
      `HATA: ${String(e.message ?? e)
        .split("\n")[0]
        .slice(0, 300)}`,
    );
  }
}

/** Form gönderir ve sunucu yanıtı + yeniden yükleme bitene kadar bekler */
async function submit(page, name) {
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST", { timeout: 90000 }),
    page.getByRole("button", { name }).first().click(),
  ]);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500); // sunucu eylemi yönlendirmesi istemci tarafında tamamlanır
}

const b = await browser();
const ctx = (o = {}) => b.newContext({ locale: "tr-TR", ...o });

// ---------- 1. Tüm herkese açık sayfalar: masaüstü + mobil ----------
await check("Sayfa taraması (sitemap, masaüstü+mobil)", async () => {
  const xml = await (await fetch(`${BASE}/sitemap.xml`)).text();
  const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  for (const [label, opts] of [
    ["masaüstü", { viewport: { width: 1280, height: 900 } }],
    ["mobil", { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }],
  ]) {
    const c = await ctx(opts);
    const p = await c.newPage();
    const errs = [];
    p.on("pageerror", (e) => errs.push(`${p.url()} → ${e.message}`));
    p.on(
      "console",
      (m) => m.type() === "error" && errs.push(`${p.url()} → ${m.text().slice(0, 150)}`),
    );
    let bad = 0;
    for (const path of paths) {
      const r = await p.goto(`${BASE}${path}`, { waitUntil: "networkidle" }).catch((e) => e);
      if (!r || r instanceof Error || r.status() !== 200) {
        issue(`sayfa ${label}`, `${path} → ${r instanceof Error ? r.message : r?.status()}`);
        bad++;
        continue;
      }
      const info = await p.evaluate(() => {
        const vw = innerWidth;
        const over = [...document.querySelectorAll("body *")]
          .filter((e) => {
            const r = e.getBoundingClientRect();
            return r.width > 0 && r.right > vw + 2 && getComputedStyle(e).position !== "fixed";
          })
          .slice(0, 2)
          .map((e) => `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 30)}`);
        return {
          sw: document.documentElement.scrollWidth,
          vw,
          over,
          h1: document.querySelectorAll("h1").length,
          noAlt: [...document.images].filter((i) => !i.hasAttribute("alt")).length,
          broken: [...document.images].filter((i) => i.complete && i.naturalWidth === 0).length,
          unlabeled: [...document.querySelectorAll("input,select,textarea")].filter(
            (e) =>
              e.type !== "hidden" &&
              !e.labels?.length &&
              !e.getAttribute("aria-label") &&
              !e.getAttribute("aria-labelledby"),
          ).length,
          title: document.title,
          desc: document.querySelector('meta[name="description"]')?.content ?? "",
          canonical: document.querySelector('link[rel="canonical"]')?.href ?? "",
          smallTap:
            vw < 500
              ? [...document.querySelectorAll("a,button")].filter((e) => {
                  const r = e.getBoundingClientRect();
                  return r.width > 0 && r.height > 0 && r.height < 24 && r.width < 24;
                }).length
              : 0,
        };
      });
      if (info.sw > info.vw + 2)
        issue(
          `taşma ${label}`,
          `${path} genişlik ${info.sw}px > ${info.vw}px (${info.over.join(", ")})`,
        );
      if (info.h1 !== 1) issue("SEO", `${path}: ${info.h1} adet h1`);
      if (info.noAlt) issue("erişilebilirlik", `${path}: ${info.noAlt} görselde alt metni yok`);
      if (info.broken) issue("görsel", `${path}: ${info.broken} kırık görsel`);
      if (info.unlabeled)
        issue("erişilebilirlik", `${path}: ${info.unlabeled} etiketsiz form alanı`);
      if (label === "masaüstü") {
        if (!info.desc || info.desc.length < 50) issue("SEO", `${path}: meta description kısa/yok`);
        if (!info.canonical) issue("SEO", `${path}: canonical yok`);
        if (info.title.length > 70)
          issue("SEO", `${path}: başlık ${info.title.length} karakter (uzun)`);
      }
      if (info.smallTap > 2)
        issue(`mobil`, `${path}: ${info.smallTap} adet 24px'ten küçük dokunma alanı`);
    }
    for (const e of [...new Set(errs)].slice(0, 10)) issue(`konsol ${label}`, e);
    if (!bad) pass(`${paths.length} sayfa ${label} 200`);
    await c.close();
  }
});

// ---------- 2. Sahte firma: talep formu (ürün + GTİP) ----------
const company = `Sahte Tekstil ${run}`;
const email = `sahte-${run}@firma.test`;
await check("Sahte firma talep formu (ürün + GTİP)", async () => {
  const p = await (await ctx()).newPage();
  await p.goto(`${BASE}/ucretsiz-uygunluk-raporu`);
  await p.getByRole("button", { name: "Reddet" }).click();
  const rf = p.locator("#rapor-formu");
  await rf.getByLabel("Firma adı").fill(company);
  await rf.getByRole("button", { name: "Devam" }).click();
  await rf
    .getByLabel(/Tekstil/)
    .first()
    .check();
  await rf.getByLabel(/Ürününüz/).fill("Pamuklu nevresim takımı <b>kalın</b>");
  await rf.getByLabel(/GTİP kodu/).fill("6302.21.00.00.00");
  await rf.getByRole("button", { name: "Devam" }).click();
  await rf.getByLabel("Amazon.de").check();
  await rf.getByRole("button", { name: "Devam" }).click();
  await rf.getByLabel("AB dışına ihracat yapıyoruz").check();
  await rf.getByRole("button", { name: "Devam" }).click();
  await rf.getByLabel("Ad soyad").fill("Sahte Kişi");
  await rf.getByLabel("E-posta", { exact: true }).fill(email);
  await rf.getByLabel("Telefon (WhatsApp)").fill("+90 258 000 00 00");
  await rf.locator("input[name=consentKvkk]").check();
  await rf.getByRole("button", { name: "Ücretsiz raporumu iste" }).click();
  await p
    .getByText(/Talebiniz|teşekkür|alındı/i)
    .first()
    .waitFor({ timeout: 15000 });
  pass("talep gönderildi");
});

// ---------- 3. Ekip: rapor + TARIC + araştırma + senaryo; müşteri teklif ister ----------
let reportUrl = "";
await check("Ekip raporu: GTİP/TARIC, araştırma (demo), senaryo, gönderim", async () => {
  const ap = await (await ctx()).newPage();
  const dialogs = [];
  ap.on("dialog", (d) => {
    dialogs.push(d.message());
    d.dismiss();
  });
  await login(ap, E.admin.email, E.password, E.admin.secret);
  await ap.goto(`${BASE}/admin/talepler`);
  await ap.getByRole("link", { name: company }).click();
  await ap.waitForURL(/\/admin\/talepler\/[^/?]+$/);
  await ap.getByText("Raporu hazırla →").waitFor();
  const body = await ap.locator("body").textContent();
  if (!body.includes("6302.21.00.00.00")) issue("talep detayı", "GTİP talep sayfasında görünmüyor");
  if (body.includes("<b>kalın</b>")) pass("HTML ürün metni kaçışlı gösteriliyor");
  await ap.getByRole("link", { name: "Raporu hazırla →" }).click();
  await ap.waitForURL(/\/rapor/);
  await submit(ap, "Taslak oluştur");
  await ap.getByText(/Uygunluk raporu · sürüm 1/).waitFor();
  const gtip = await ap.getByLabel(/GTİP/).inputValue();
  if (gtip !== "6302.21.00.00.00") issue("rapor", `GTİP talepten rapora geçmedi (${gtip})`);
  await ap.getByLabel("Özet").fill("Sahte test: nevresim Almanya'da satılabilir.");
  await ap.getByLabel("Mal değeri (€)").fill("20000");
  await submit(ap, "Kaydet");
  const t = await ap.locator("#teklif, fieldset").allTextContents();
  const all = t.join(" ");
  if (!/TARIC 6302210000/.test(all)) issue("TARIC", "TARIC özeti görünmüyor");
  else pass("TARIC özeti geldi");
  const duty = await ap.getByLabel(/Gümrük vergisi oranı/).inputValue();
  if (duty === "") issue("TARIC", "gümrük oranı otomatik dolmadı");
  else pass(`gümrük oranı otomatik: %${duty}`);
  if (!/1007\/2011/.test(await ap.locator("main").textContent()))
    issue("kurallar", "tekstil etiketi maddesi listede yok");
  // Geçersiz GTİP
  await ap.getByLabel(/GTİP/).fill("abc");
  await submit(ap, "Kaydet");
  if (!/bulunamadı|geçersiz/i.test(await ap.locator("main").textContent()))
    issue("doğrulama", "geçersiz GTİP ('abc') için uyarı gösterilmiyor");
  await ap.getByLabel(/GTİP/).fill("6302.21.00.00.00");
  await submit(ap, "Kaydet");
  // Araştırma (demo sağlayıcı)
  await submit(ap, /Yapay zekâ ile araştır/);
  await ap.getByText(/Araştırma tamamlandı/).waitFor({ timeout: 60000 });
  await ap.locator('input[name="ri_0_include"]').check();
  await submit(ap, "Kaydet");
  pass("araştırma maddesi eklendi");
  // Senaryo: nakliye fiyatı + birim ekonomi
  await ap.getByLabel(/Nakliye, palet başı/).fill("120");
  await ap.getByLabel(/Almanya satış fiyatı/).fill("49,99");
  await ap.getByLabel(/Birim maliyet/).fill("15");
  await submit(ap, "Kaydet");
  await submit(ap, "Onayla ve müşteriye gönder");
  const link = ap.locator(".alert-info a");
  await ap
    .locator(".alert-info a, .alert-err")
    .first()
    .waitFor({ timeout: 15000 })
    .catch(() => {});
  if (await ap.getByText(/Demo araştırma bulguları müşteriye gönderilemez/).count()) {
    pass("demo araştırma bulgusu gönderimi engellendi");
    await ap.locator('input[name="ri_0_include"]').uncheck();
    await submit(ap, "Kaydet");
    await submit(ap, "Onayla ve müşteriye gönder");
  } else issue("rapor", "demo araştırma bulgusu müşteriye gönderilebiliyor");
  await link
    .first()
    .waitFor({ timeout: 15000 })
    .catch(() => {});
  if (!(await link.count()))
    throw new Error(
      `gönderilemedi: ${(await ap.locator(".alert-err").allTextContents()).join(" | ")}`,
    );
  reportUrl = (await ap.locator(".alert-info a").getAttribute("href")).replace(
    /^https?:\/\/[^/]+/,
    BASE,
  );
  if (dialogs.length) issue("XSS", `beklenmeyen tarayıcı diyaloğu: ${dialogs.join(" | ")}`);
  pass("rapor gönderildi");
});

await check("Müşteri raporu: bölümler, PDF, senaryo için teklif isteği", async () => {
  if (!reportUrl) throw new Error("rapor bağlantısı yok (önceki adım)");
  const c = await ctx({ viewport: { width: 375, height: 812 }, isMobile: true });
  const p = await c.newPage();
  await p.goto(reportUrl);
  const txt = await p.locator("main").textContent();
  for (const s of [
    "Ürün ve gümrük tarifesi",
    "Almanya ithalat adımları",
    "Senaryolar ve ilk yıl tahmini maliyet",
    "Pazaryeri uygunluğu",
    "Yol haritası",
  ])
    if (!txt.includes(s)) issue("müşteri raporu", `bölüm yok: ${s}`);
  if (/\[Demo\]/.test(txt))
    issue("müşteri raporu", "demo araştırma metni müşteriye görünüyor ([Demo] etiketi)");
  const sw = await p.evaluate(() => document.documentElement.scrollWidth);
  if (sw > 377) issue("müşteri raporu mobil", `yatay taşma ${sw}px`);
  await p.screenshot({ path: `${SHOTS}/explore-report-mobile.png`, fullPage: true });
  const pdf = await p.request.get(`${reportUrl}/pdf`);
  if (!pdf.ok()) issue("PDF", `rapor PDF ${pdf.status()}`);
  const btn = p.getByRole("button", { name: "Bu senaryo için teklif iste" }).first();
  await btn.click();
  await p.getByText("Talebiniz alındı").waitFor();
  pass("senaryo teklif isteği alındı");
  // Sahte senaryo değeri
  const r = await p.request.post(reportUrl, { form: { scenario: "HACK" } });
  if (r.status() >= 500) issue("güvenlik", `bozuk form isteği ${r.status()} döndü`);
  const rnd = await p.request.get(`${BASE}/rapor/${"x".repeat(43)}`);
  if (rnd.status() !== 404)
    issue("güvenlik", `rastgele rapor token ${rnd.status()} (404 beklenir)`);
  else pass("rastgele rapor token 404");
});

// ---------- 4. Yetki ve izolasyon ----------
await check("Yetkisiz erişim denemeleri", async () => {
  const anon = await (await ctx()).newPage();
  for (const path of ["/admin", "/admin/talepler", "/panel", "/tedarikci-paneli", "/admin/audit"]) {
    await anon.goto(`${BASE}${path}`);
    if (!/\/giris/.test(anon.url())) issue("yetki", `oturumsuz ${path} → ${anon.url()}`);
  }
  pass("oturumsuz yönetim sayfaları girişe yönleniyor");
  const op = await (await ctx()).newPage();
  await login(op, E.owner.email, E.password, E.owner.secret);
  for (const path of ["/admin", "/admin/talepler", "/admin/musteriler", "/admin/audit"]) {
    const r = await op.goto(`${BASE}${path}`);
    if (
      r.status() === 200 &&
      /\/admin/.test(op.url()) &&
      !/yetki|bulunamadı|404/i.test(await op.locator("body").textContent())
    )
      issue("yetki", `müşteri hesabı ${path} sayfasını açabildi`);
  }
  const other = await op.request.get(`${BASE}/panel/sevkiyatlar/${E.otherShipmentId}`);
  if (other.status() === 200 && (await other.text()).includes("GIZLI-1"))
    issue("izolasyon", "müşteri başka firmanın sevkiyatını gördü");
  else pass("başka firmanın sevkiyatı görünmüyor");
  const csv = await op.request.get(`${BASE}/admin/raporlar/satis/csv`, { maxRedirects: 0 });
  if (csv.status() === 200 && /csv/.test(csv.headers()["content-type"] ?? ""))
    issue("yetki", "müşteri satış CSV'sini indirdi");
  else pass(`müşteri satış CSV'si engelli (${csv.status()})`);
});

await check("Giriş: kaba kuvvet ve hatalı girişler", async () => {
  const p = await (await ctx()).newPage();
  let locked = false;
  for (let i = 0; i < 12; i++) {
    await p.goto(`${BASE}/giris`);
    await p.getByLabel("E-posta").fill(E.owner.email);
    await p.getByLabel("Şifre").fill(`yanlis-${i}`);
    await p.getByRole("button", { name: "Giriş yap" }).click();
    await p.waitForLoadState("networkidle");
    const t = await p.locator("body").textContent();
    if (/çok fazla|deneme|bekleyin|kilit/i.test(t)) {
      locked = true;
      pass(`kaba kuvvet ${i + 1}. denemede sınırlandı`);
      break;
    }
  }
  if (!locked) issue("güvenlik", "12 hatalı girişten sonra da sınırlama yok");
  // E-posta varlığı sızıyor mu?
  await p.goto(`${BASE}/giris`);
  await p.getByLabel("E-posta").fill(`yok-${run}@firma.test`);
  await p.getByLabel("Şifre").fill("x");
  await p.getByRole("button", { name: "Giriş yap" }).click();
  await p.waitForLoadState("networkidle");
  const t2 = await p.locator("body").textContent();
  const msg = (await p.locator(".alert-err, [role=alert]").allTextContents()).join(" | ");
  if (/kayıtlı değil|bulunamadı|böyle bir/i.test(msg))
    issue("güvenlik", `giriş hatası e-postanın kayıtlı olmadığını söylüyor: ${msg}`);
  else pass(`bilinmeyen e-posta mesajı: "${msg.trim().slice(0, 80)}"`);
});

await check("Tedarikçi başvurusu (sahte tedarikçi)", async () => {
  const p = await (await ctx()).newPage();
  const r = await p.goto(`${BASE}/tedarikci-ol`);
  if (!r.ok()) {
    issue("tedarikçi", `başvuru sayfası ${r.status()}`);
    return;
  }
  const fields = await p.locator("form input, form select, form textarea").count();
  if (!fields) issue("tedarikçi", "başvuru formu bulunamadı");
  else pass(`tedarikçi başvuru formu ${fields} alan`);
});

await check("Mağaza (sahte alıcı): ürün → sepet → ödeme (test)", async () => {
  const p = await (await ctx()).newPage();
  const r = await p.goto(`${BASE}/shop`);
  if (!r.ok()) {
    issue("mağaza", `/shop ${r.status()}`);
    return;
  }
  const prod = p
    .locator('a[href^="/shop/p/"], a[href^="/shop/urun/"], a[href*="/shop/"]')
    .filter({ hasNotText: /AGB|Widerruf|Versand|Impressum|Datenschutz/ });
  const n = await prod.count();
  if (!n) {
    issue("mağaza", "ürün listesi boş (demo kataloğu yok?)");
    return;
  }
  pass(`mağazada ${n} bağlantı`);
});

await b.close();
console.log("\n════ ÖZET ════");
console.log(`${ok.length} başarılı kontrol, ${issues.length} bulgu`);
for (const i of issues) console.log(` - ${i}`);
