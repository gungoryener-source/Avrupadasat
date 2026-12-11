// Müşteri turu: müşteri hesabıyla panelin her bölümü menüden açılır; sayfa hatası, konsol hatası,
// mobil taşma ve bölümün ana işlemi (düğme/form) kontrol edilir. Bulguları listeler, durmaz.
// Kullanım: E2E_BASE=http://localhost:3100 node e2e/customer-tour.mjs
import { BASE, browser, login, seedE2E, SHOTS } from "./lib.mjs";

const E = seedE2E();
const issues = [];
const note = (m) => {
  issues.push(m);
  console.log(`  ✘ ${m}`);
};

// Bölüm → müşterinin orada yapabilmesi beklenen ana iş (düğme/bağlantı/form metni)
const EXPECT = {
  "/panel": /Sevkiyat|sevkiyat/,
  "/panel/sirketim": /Kaydet|Firma/,
  "/panel/sirket": /Kuruluş|adım|Adım/,
  "/panel/vergi": /Vergi|USt|EORI/,
  "/panel/belgeler": /Yükle|Belge/,
  "/panel/stok": /Stok|SKU/,
  "/panel/sevkiyatlar": /Sevkiyat|ASN|Palet/,
  "/panel/siparisler": /Sipariş/,
  "/panel/iadeler": /İade/,
  "/panel/pazaryerleri": /Amazon|eBay/,
  "/panel/katalog": /Katalog|Ürün/,
  "/panel/tedarikciler": /Tedarikçi/,
  "/panel/gorevler": /Görev/,
  "/panel/destek": /Talep|Destek/,
  "/panel/abonelik": /Paket|Fatura/,
  "/panel/faturalar": /Fatura/,
  "/panel/raporlar": /Maliyet|Rapor/,
  "/panel/ayarlar": /Ayar|Bildirim|Dil/,
  "/panel/mesajlar": /Mesaj/,
  "/panel/kullanicilar": /Kullanıcı|Davet/,
  "/panel/hesap": /Hesab|Sil/,
  "/panel/bildirimler": /Bildirim/,
};

const b = await browser();
for (const [label, opts] of [
  ["masaüstü", { viewport: { width: 1280, height: 900 } }],
  ["mobil", { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }],
]) {
  console.log(`\n• Müşteri turu (${label})`);
  const p = await (await b.newContext({ locale: "tr-TR", ...opts })).newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(`${new URL(p.url()).pathname}: ${e.message.slice(0, 140)}`));
  p.on("console", (m) => {
    if (m.type() === "error" && !/googletagmanager|facebook|Failed to load resource/.test(m.text()))
      errs.push(`${new URL(p.url()).pathname}: ${m.text().slice(0, 140)}`);
  });
  await login(p, E.owner.email, E.password, E.owner.secret);

  // Menüden ulaşılabilen bölümler
  await p.goto(`${BASE}/panel`);
  const navLinks = await p.$$eval('a[href^="/panel"]', (as) => [
    ...new Set(as.map((a) => a.getAttribute("href").split(/[?#]/)[0])),
  ]);
  const reachable = new Set(navLinks);
  const all = Object.keys(EXPECT);
  for (const path of all) {
    if (!reachable.has(path) && label === "masaüstü") {
      // Ana sayfadan değil ama bir alt sayfadan bağlantı var mı?
      let via = "";
      for (const from of navLinks.slice(0, 30)) {
        await p.goto(`${BASE}${from}`);
        if (await p.locator(`a[href^="${path}"]`).count()) {
          via = from;
          break;
        }
      }
      if (!via)
        note(`${path}: hiçbir menü veya sayfadan bağlantı yok (yalnız adres yazarak açılıyor)`);
      else console.log(`  · ${path} menüde değil, ${via} içinden açılıyor`);
    }
  }

  for (const path of all) {
    const r = await p.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
    if (!r || r.status() !== 200) {
      note(`${label} ${path}: durum ${r?.status()}`);
      continue;
    }
    if (!/\/panel/.test(p.url())) {
      note(`${label} ${path}: ${p.url()} adresine yönlendi`);
      continue;
    }
    const body = await p.locator("body").textContent();
    if (/Bir hata oluştu|Something went wrong|Application error/i.test(body))
      note(`${label} ${path}: hata ekranı`);
    if (!EXPECT[path].test(body)) note(`${label} ${path}: beklenen içerik yok (${EXPECT[path]})`);
    const m = await p.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      vw: innerWidth,
      over: [...document.querySelectorAll("main *")]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return (
            r.width > 0 && r.right > innerWidth + 2 && !e.closest(".tbl-wrap,[style*='overflow']")
          );
        })
        .slice(0, 2)
        .map((e) => `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 25)}`),
      empty: !document.querySelector("main")?.textContent.trim(),
    }));
    if (m.sw > m.vw + 2) note(`${label} ${path}: yatay taşma ${m.sw}px (${m.over.join(", ")})`);
    if (m.empty) note(`${label} ${path}: içerik boş`);
    if (label === "mobil")
      await p.screenshot({ path: `${SHOTS}/tour-${path.replace(/\//g, "_")}.png` });
  }
  for (const e of [...new Set(errs)].slice(0, 15)) note(`${label} konsol: ${e}`);
}
await b.close();
console.log(`\n════ ${issues.length} bulgu ════`);
for (const i of issues) console.log(` - ${i}`);
