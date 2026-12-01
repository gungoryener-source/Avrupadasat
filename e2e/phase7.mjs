// Faz 6 uçtan uca: satış hattı → uygunluk raporu → teklif revizyonu → soru/red →
// görüşme randevusu → huni raporu; onaysız durumda üçüncü taraf isteği yok.
import { createHmac } from "node:crypto";
import { assert, BASE, browser, login, seedE2E, SHOTS, step } from "./lib.mjs";

const E = seedE2E();
const run = Date.now();
const company = `E2E Satış ${run}`;
const email = `e2e-satis-${run}@firma.test`;

function nextWeekday(days = 2) {
  const d = new Date(Date.now() + days * 86_400_000);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setTime(d.getTime() + 86_400_000);
  return d.toISOString().slice(0, 10);
}

const b = await browser();
try {
  const vp = await (await b.newContext({ locale: "tr-TR" })).newPage();
  const tp = [];
  vp.on("request", (r) => {
    if (
      /googletagmanager|google-analytics|doubleclick|facebook\.net|facebook\.com\/tr/.test(r.url())
    )
      tp.push(r.url());
  });

  let s = step("Ziyaretçi çerezleri reddeder ve iletişim formundan rapor ister");
  await vp.goto(`${BASE}/iletisim?utm_source=linkedin&utm_campaign=e2e-${run}`);
  await vp.getByRole("dialog", { name: "Çerez tercihleriniz" }).waitFor();
  await vp.getByRole("button", { name: "Reddet" }).click();
  const lf = vp.locator("#iletisim-formu");
  await lf.getByLabel("Firma adı").fill(company);
  await lf.getByLabel("E-posta", { exact: true }).fill(email);
  await lf.getByLabel("Telefon (WhatsApp)").fill("+90 212 000 00 00");
  await lf.getByLabel("Ürün kategorisi").selectOption("tekstil");
  await lf.locator("input[name=consentKvkk]").check();
  await lf.locator("input[name=marketingConsent]").check();
  await lf.getByRole("button", { name: "Ücretsiz raporumu iste" }).click();
  await vp.getByText("Talebiniz alındı").waitFor();
  s.ok();

  const ap = await (await b.newContext({ locale: "tr-TR" })).newPage();
  await login(ap, E.admin.email, E.password, E.admin.secret);

  s = step("Satış hattında talep: sayaç, sorumlu ataması, kayıp nedeni zorunlu");
  await ap.goto(`${BASE}/admin/talepler`);
  const row = ap.getByRole("row", { name: new RegExp(company) });
  assert((await row.textContent()).includes("linkedin"), "kaynak yok");
  assert(/Rapor için \d+ sa kaldı/.test(await row.textContent()), "48 saat sayacı yok");
  await row.getByRole("link", { name: company }).click();
  await ap.getByLabel("Sorumlu").selectOption({ index: 1 });
  await ap.getByRole("button", { name: "Ata" }).click();
  await ap.getByLabel("Durum").selectOption("LOST");
  await ap.getByRole("button", { name: "Kaydet" }).first().click();
  await ap.getByText("Kaybedilme nedeni seçin").waitFor();
  await ap.getByLabel("Durum").selectOption("CONTACTED");
  await ap.getByRole("button", { name: "Kaydet" }).first().click();
  // Aşama geçmişinde yeni kayıt (sunucu yönlendirmesinden sonra)
  await ap.locator("li", { hasText: /^Görüşme ·/ }).waitFor();
  const leadUrl = ap.url().split("?")[0];
  s.ok();

  s = step("Uygunluk raporu: taslak, özetsiz gönderim reddi, kaydet, gönder");
  await ap.getByRole("link", { name: "Raporu hazırla →" }).click();
  await ap.getByRole("button", { name: "Taslak oluştur" }).click();
  await ap.getByText("Uygunluk raporu · sürüm 1").waitFor();
  await ap.getByRole("button", { name: "Onayla ve müşteriye gönder" }).click();
  await ap.getByText("Göndermeden önce özet yazın").waitFor();
  await ap.getByLabel("Mal değeri (€)").fill("5000");
  await ap.getByLabel(/Gümrük vergisi oranı/).fill("0");
  await ap.getByLabel("Özet").fill("E2E: ürünleriniz Almanya'da satışa uygun görünüyor.");
  await ap.getByRole("button", { name: "Kaydet" }).click();
  await ap.getByText("Kaydedildi.").waitFor();
  const pdfPreview = await ap.request.get(`${leadUrl}/rapor/pdf`);
  assert((await pdfPreview.body()).subarray(0, 5).toString() === "%PDF-", "rapor önizleme PDF yok");
  await ap.getByRole("button", { name: "Onayla ve müşteriye gönder" }).click();
  await ap.locator(".alert-info a, .alert-err").first().waitFor();
  if (await ap.locator(".alert-err").count())
    throw new Error(`Rapor gönderilemedi: ${await ap.locator(".alert-err").first().textContent()}`);
  const reportLink = await ap.locator(".alert-info a").getAttribute("href");
  assert(reportLink.includes("/rapor/"), "rapor bağlantısı yok");
  await ap.screenshot({ path: `${SHOTS}/70-report-sent.png` });
  s.ok();

  s = step("Müşteri raporu açar; PDF iner; token sayfası no-referrer");
  const cp = await (await b.newContext({ locale: "tr-TR" })).newPage();
  const reportUrl = reportLink.replace(/^https?:\/\/[^/]+/, BASE);
  const rr = await cp.goto(reportUrl);
  assert(
    rr.headers()["referrer-policy"] === "no-referrer",
    "rapor sayfasında referrer koruması yok",
  );
  await cp.getByText("1. Uyum kontrol listesi").waitFor();
  await cp.getByText("LUCID ambalaj kaydı").waitFor();
  const rpdf = await cp.request.get(`${reportUrl}/pdf`);
  assert(rpdf.ok() && (await rpdf.body()).subarray(0, 5).toString() === "%PDF-", "müşteri PDF yok");
  await cp.screenshot({ path: `${SHOTS}/71-report-public.png`, fullPage: true });
  s.ok();

  s = step("Teklif, revizyon: eski bağlantı geçersiz; dahil/hariç listesi");
  await ap.goto(leadUrl);
  await ap.getByLabel("Paket").selectOption("OPERASYON");
  await ap.getByLabel("Şirket").selectOption("UG");
  await ap.getByRole("button", { name: "Teklif oluştur" }).click();
  await ap.waitForURL(/\/admin\/teklifler\//);
  await ap.getByRole("button", { name: "Müşteriye gönder" }).click();
  const link1 = (await ap.locator(".alert-info a").getAttribute("href")).replace(
    /^https?:\/\/[^/]+/,
    BASE,
  );
  await ap.goto(leadUrl);
  await ap.getByLabel("Paket").selectOption("PAZARA_GIRIS");
  await ap.getByRole("button", { name: "Revize teklif oluştur" }).click();
  await ap.waitForURL(/\/admin\/teklifler\//);
  await ap.getByText("Revizyon 2", { exact: true }).first().waitFor();
  await ap.getByRole("button", { name: "Müşteriye gönder" }).click();
  const link2 = (await ap.locator(".alert-info a").getAttribute("href")).replace(
    /^https?:\/\/[^/]+/,
    BASE,
  );
  const quoteAdminUrl = ap.url();
  await cp.goto(link1);
  await cp.getByText("güncellenmiş bir teklif gönderildi").waitFor();
  await cp.goto(link2);
  await cp.getByText("Teklife dahil").waitFor();
  await cp.getByText("Dahil değil").waitFor();
  await cp.getByText(/noter ve sicil masrafları tahminen/).waitFor();
  s.ok();

  s = step("Müşteri soru sorar, sonra teklifi reddeder; talep Kaybedildi");
  await cp.getByText("Teklifle ilgili bir sorum var").click();
  await cp.getByLabel("Sorunuz").fill("Depo sigortası fiyata dahil mi?");
  await cp.getByRole("button", { name: "Soruyu gönder" }).click();
  await cp.getByText("Sorunuzu aldık").waitFor();
  await cp.getByText("Teklifi kabul etmiyorum").click();
  await cp.getByLabel("Neden").selectOption("PRICE");
  await cp.getByRole("button", { name: "Teklifi reddet" }).click();
  await cp.getByText("Geri bildiriminiz için teşekkürler").waitFor();
  await ap.goto(quoteAdminUrl);
  await ap.getByText("Müşteri reddetti").waitFor();
  await ap.getByText("Depo sigortası fiyata dahil mi?").waitFor();
  await ap.getByRole("button", { name: "Yanıtlandı" }).click();
  await ap.getByText(/yanıtlandı \d/).waitFor();
  await ap.goto(leadUrl);
  assert(await ap.getByText("Kaybedildi", { exact: true }).count(), "talep kaybedildi değil");
  s.ok();

  s = step("Görüşme randevusu: hatalı gün reddi, talep, .ics; ekip listesinde");
  await vp.goto(`${BASE}/gorusme-planla`);
  await vp.getByLabel("Ad soyad").fill("E2E Kişi");
  await vp.getByLabel("Firma", { exact: true }).fill(company);
  await vp.getByLabel("E-posta", { exact: true }).fill(email);
  await vp.getByLabel("Telefon").fill("+90 212 000 00 00");
  await vp
    .getByLabel("Tercih ettiğiniz gün (hafta içi)")
    .fill(new Date().toISOString().slice(0, 10));
  await vp.locator("input[name=consentKvkk]").check();
  await vp.getByRole("button", { name: "Görüşme talep et" }).click();
  await vp.getByText("Hafta içi bir gün seçin").waitFor();
  await vp.getByLabel("Tercih ettiğiniz gün (hafta içi)").fill(nextWeekday());
  await vp.locator("input[name=consentKvkk]").check();
  await vp.getByRole("button", { name: "Görüşme talep et" }).click();
  await vp.getByText("Görüşme talebiniz alındı").waitFor();
  const ics = await vp.getByRole("link", { name: "Takvime ekle (.ics)" }).getAttribute("href");
  assert(
    ics.startsWith("data:text/calendar") && decodeURIComponent(ics).includes("BEGIN:VEVENT"),
    ".ics yok",
  );
  assert(tp.length === 0, `Onay reddedildiği halde üçüncü taraf isteği: ${tp.join(", ")}`);
  await ap.goto(`${BASE}/admin/randevular`);
  const arow = ap.getByRole("row", { name: new RegExp(company) });
  await arow.waitFor();
  await arow.getByLabel("Durum").selectOption("CONFIRMED");
  await arow.getByRole("button", { name: "Kaydet" }).click();
  await ap.getByRole("link", { name: "Onaylandı" }).click();
  await ap.getByRole("row", { name: new RegExp(company) }).waitFor();
  s.ok();

  s = step("Satış hunisi raporu ve CSV'ler");
  await ap.goto(`${BASE}/admin/raporlar/satis?gun=30`);
  await ap.getByText("Kaybedilme nedenleri").waitFor();
  await ap.getByText(`e2e-${run}`).waitFor();
  const csv = await ap.request.get(`${BASE}/admin/raporlar/satis/csv?gun=30`);
  assert(csv.ok() && (await csv.text()).includes(`kampanya`), "huni CSV yok");
  const gads = await ap.request.get(`${BASE}/admin/raporlar/satis/donusum?tur=won`);
  assert(gads.ok() && (await gads.text()).startsWith("Google Click ID"), "Google Ads CSV yok");
  await ap.screenshot({ path: `${SHOTS}/72-funnel.png`, fullPage: true });
  s.ok();

  if (process.env.AUTH_SECRET) {
    s = step("Takip e-postalarından çıkış: bağlantı açmak tek başına çıkarmaz");
    const leadId = leadUrl.split("/").pop();
    const sig = createHmac("sha256", process.env.AUTH_SECRET)
      .update(`unsub:${leadId}`)
      .digest("base64url")
      .slice(0, 32);
    await cp.goto(`${BASE}/takip-iptal/${leadId}.${sig}`);
    await cp.getByRole("button", { name: "Hatırlatmalardan çık" }).click();
    await cp.getByText("Hatırlatma e-postalarından çıktınız").waitFor();
    await cp.goto(`${BASE}/takip-iptal/${leadId}.sahte`);
    await cp.getByText("Bağlantı geçersiz").waitFor();
    s.ok();
  }

  s = step("Partner ve müşteri satış ekranlarını göremez");
  const pp = await (await b.newContext({ locale: "tr-TR" })).newPage();
  await login(pp, E.owner.email, E.password, E.owner.secret);
  for (const path of ["/admin/talepler", "/admin/randevular", "/admin/raporlar/satis"]) {
    await pp.goto(`${BASE}${path}`);
    assert(!pp.url().endsWith(path), `müşteri ${path} sayfasını görebiliyor`);
  }
  const leak = await pp.request.get(`${BASE}/admin/raporlar/satis/csv`);
  assert(!(await leak.text()).includes("kayip_nedeni"), "müşteri huni CSV'sini indirebiliyor");
  s.ok();

  console.log("\nFaz 6 uçtan uca: GEÇTİ");
} catch (e) {
  console.error("\n", e);
  process.exitCode = 1;
} finally {
  await b.close();
}
