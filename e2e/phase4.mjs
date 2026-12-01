// Aşama 4 uçtan uca: satış kilidi, Amazon (demo) siparişleri, kargo, iade, fatura, skor kartı
import { assert, BASE, browser, login, seedE2E, SHOTS, step } from "./lib.mjs";

const E = seedE2E();
const b = await browser();
try {
  const oc = await b.newContext({ locale: "tr-TR" });
  const op = await oc.newPage();
  const ac = await b.newContext({ locale: "tr-TR" });
  const ap = await ac.newPage();

  let s = step("Hazırlık: katalog (müşteri), stok sayımı ve palet (ekip)");
  await login(op, E.owner.email, E.password, E.owner.secret);
  await op.goto(`${BASE}/panel/stok`);
  await op.getByLabel("veya yapıştırın").fill("sku;ad\nHV-50;Havlu 50x90\nHV-70;Havlu 70x140");
  await op.getByRole("button", { name: "İçe aktar" }).click();
  await op.getByText("2 ürün eklendi").waitFor();
  await login(ap, E.admin.email, E.password, E.admin.secret);
  await ap.goto(`${BASE}/admin/musteriler/${E.tenantId}?sekme=depo`);
  await ap.getByLabel("Sayım CSV").fill("sku;miktar\nHV-50;20\nHV-70;5");
  await ap.getByRole("button", { name: "Sayımı işle" }).click();
  await ap.getByLabel("Kullanılan palet").fill("4");
  await ap.getByRole("button", { name: "Kaydet", exact: true }).first().waitFor();
  await ap.locator('form:has(input[name="pallets"]) button').click();
  await ap.waitForTimeout(500);
  s.ok();

  s = step("Satış kilidi: vergi numaraları gelmeden kanal bağlanamıyor");
  await op.goto(`${BASE}/panel/siparisler`);
  await op.getByText("Satış kanalları vergi numaraları tamamlanınca bağlanabilir").waitFor();
  s.ok();

  s = step("Ekip vergi no ve USt-IdNr adımlarını tamamlıyor → kilit açılıyor");
  await ap.goto(`${BASE}/admin/musteriler/${E.tenantId}?sekme=sirket`);
  // Tek kaynak: "Tamam" için resmî değer zorunlu; değer şirket kaydına yazılır
  const VALUES = { VERGI_NO: ["taxNumber", "12/345/67890"], UST_ID: ["vatId", "DE123456789"] };
  for (const [step, [field, value]] of Object.entries(VALUES)) {
    const form = ap.locator(`form:has(input[name="step"][value="${step}"])`);
    await form.locator('select[name="status"]').selectOption("TAMAM");
    const input = form.locator(`input[name="v_${field}"]`);
    await input.waitFor();
    if (step === "UST_ID") {
      // Hatalı biçim reddedilir, adım kapanmaz
      await input.fill("DE12");
      await form.getByRole("button", { name: "Kaydet" }).click();
      await form.getByText("USt-IdNr. biçimi").waitFor();
    }
    await input.fill(value);
    await form.getByRole("button", { name: "Kaydet" }).click();
    await form.getByText("Kaydedildi").waitFor();
  }
  await op.goto(`${BASE}/panel/vergi`);
  await op.getByText("DE123456789").first().waitFor();
  assert(!(await op.content()).includes("Kayıt sürüyor"), "Vergi sayfası USt-IdNr. bekliyor diyor");
  await op.goto(`${BASE}/panel/siparisler`);
  await op.getByRole("button", { name: "Bağla" }).first().waitFor();
  s.ok();

  s = step("Amazon (demo) bağlanıyor, siparişler çekiliyor ve stok rezerve ediliyor");
  await op
    .locator('form:has(input[value="AMAZON"])')
    .getByRole("button", { name: "Bağla" })
    .click();
  await op.getByText("Bağlı (demo)").waitFor();
  await op.getByRole("button", { name: "Siparişleri şimdi çek" }).click();
  await op.locator("tbody").getByText("Hazırlanıyor").first().waitFor();
  const orderRows = await op.locator("tbody tr", { hasText: "Amazon.de" }).count();
  assert(orderRows === 3, `sipariş sayısı ${orderRows}`);
  await op.goto(`${BASE}/panel/stok`);
  const reserved = Number(
    (await op.getByRole("row", { name: /HV-50/ }).locator("td").nth(4).textContent()).trim(),
  );
  assert(reserved > 0, "rezervasyon yok");
  s.ok();

  s = step("Ekip ilk siparişi kargoluyor (geçersiz takip no reddediliyor)");
  await ap.goto(`${BASE}/admin/siparisler`);
  const first = ap.locator("tbody tr", { hasText: "E2E Tekstil" }).first();
  const ext = (await first.locator(".mono").first().textContent()).trim();
  await first.getByLabel(`${ext} takip no`).fill("x");
  await first.getByRole("button", { name: "Kargolandı" }).click();
  await ap.getByText("Geçersiz takip numarası").waitFor();
  assert((await ap.getByText(ext).count()) === 1, "geçersiz takip no kabul edildi");
  const row = ap.locator("tbody tr", { hasText: ext });
  await row.getByLabel(`${ext} koli sayısı`).fill("2");
  await row.getByRole("button", { name: "Paketlendi" }).click();
  await ap.getByText("Sipariş paketlendi.").waitFor();
  await row.locator("text=Paketlendi").first().waitFor();
  await row.getByLabel(`${ext} takip no`).fill("00340434161234567890");
  await row.getByRole("button", { name: "Kargolandı" }).click();
  await ap.waitForTimeout(800);
  assert((await ap.getByText(ext).count()) === 0, "sipariş kuyrukta kaldı");
  await op.goto(`${BASE}/panel/siparisler`);
  await op.getByText("DHL 00340434161234567890").waitFor();
  await ap.goto(`${BASE}/admin/siparisler?gorunum=kargoda`);
  await ap
    .locator("tbody tr", { hasText: ext })
    .getByRole("button", { name: "Teslim edildi" })
    .click();
  await ap.getByText("Teslim edildi olarak işaretlendi.").waitFor();
  await op.reload();
  await op.locator("tr", { hasText: ext }).getByText("Teslim edildi").waitFor();
  s.ok();

  s = step("Toplu işlem: toplama listesi ve Lieferschein PDF, toplu etiket; kesim sayacı");
  await ap.goto(`${BASE}/admin/siparisler`);
  await ap.getByText(/Kargo kesimi 14:00 \(Berlin\)/).waitFor();
  const boxes = ap.locator('input[type="checkbox"][name="ids"]:not([disabled])');
  const nBox = await boxes.count();
  assert(nBox >= 1, "seçilebilir sipariş yok");
  const ids = [];
  for (let i = 0; i < nBox; i++) ids.push(await boxes.nth(i).getAttribute("value"));
  for (const tur of ["toplama", "lieferschein"]) {
    const res = await ap.request.get(
      `${BASE}/admin/siparisler/belge?tur=${tur}&${ids.map((x) => `ids=${x}`).join("&")}`,
    );
    assert(res.status() === 200, `${tur} PDF durum ${res.status()}`);
    const body = await res.body();
    assert(body.subarray(0, 4).toString() === "%PDF", `${tur} PDF değil`);
  }
  // Müşteri oturumu ekip belgesine erişemez
  const denied = await op.request.get(`${BASE}/admin/siparisler/belge?tur=toplama&ids=${ids[0]}`, {
    maxRedirects: 0,
  });
  assert(denied.status() !== 200, "müşteri toplama listesini aldı");
  await boxes.first().check();
  const [tab] = await Promise.all([
    ap.context().waitForEvent("page"),
    ap.getByRole("button", { name: "Lieferschein (PDF)" }).click(),
  ]);
  await tab.waitForLoadState();
  assert(/belge\?.*tur=lieferschein/.test(tab.url()), `Lieferschein sekmesi: ${tab.url()}`);
  await tab.close();
  await ap.getByRole("button", { name: "Etiket oluştur ve kargola" }).first().click();
  await ap.getByText(/Etiket ve kargo: \d+ sipariş tamam/).waitFor();
  s.ok();

  s = step("Müşteri elle/B2B sipariş giriyor, kâr sütunu ve CSV");
  await op.goto(`${BASE}/panel/siparisler`);
  await op.locator("summary", { hasText: "Elle / B2B sipariş gir" }).click();
  await op.locator("#mo-company").fill("Muster Handels GmbH");
  await op.locator("#mo-name").fill("Max Muster");
  await op.locator("#mo-street").fill("Hauptstraße 1");
  await op.locator("#mo-zip").fill("10115");
  await op.locator("#mo-city").fill("Berlin");
  await op.getByLabel("Sipariş ürünü 1", { exact: true }).selectOption({ index: 1 });
  await op.getByLabel("Sipariş ürünü 1 adedi").fill("1");
  await op.getByLabel("Sipariş ürünü 1 birim fiyatı").fill("19,90");
  await op.getByRole("button", { name: "Siparişi oluştur" }).click();
  await op.getByText(/Sipariş oluşturuldu/).waitFor();
  await op.locator("tbody tr", { hasText: "Elle / B2B" }).first().waitFor();
  await op.getByRole("columnheader", { name: "Net kâr" }).waitFor();
  const csv = await op.request.get(`${BASE}/panel/siparisler/csv`);
  assert(csv.status() === 200, `CSV durum ${csv.status()}`);
  const text = await csv.text();
  assert(text.startsWith("\uFEFF") || text.includes("net_kar_eur"), "CSV başlığı yok");
  assert(text.includes("Elle / B2B"), "elle sipariş CSV'de yok");
  s.ok();

  s = step("Alıcı /retoure: sipariş no + PLZ doğrulama, iade bildirimi; depo teslim alıyor");
  // Elle siparişi kargola (takip no ile)
  await ap.goto(`${BASE}/admin/siparisler`);
  const mrow = ap.locator("tbody tr", { hasText: "Muster Handels GmbH" }).first();
  const mext = (await mrow.locator(".mono").first().textContent()).trim();
  await mrow.getByLabel(`${mext} takip no`).fill("00340434169999999999");
  await mrow.getByRole("button", { name: "Kargolandı" }).click();
  await ap.waitForTimeout(800);
  const buyer = await (await browser()).newPage();
  await buyer.goto(`${BASE}/retoure`);
  await buyer.locator("#rt-order").fill(mext);
  await buyer.locator("#rt-zip").fill("99999");
  await buyer.getByRole("button", { name: "Bestellung suchen" }).click();
  await buyer.getByText(/keine Bestellung mit dieser Bestellnummer/).waitFor();
  assert((await buyer.locator("#rt-order").inputValue()) === mext, "sipariş no silindi");
  await buyer.locator("#rt-zip").fill("10115");
  await buyer.getByRole("button", { name: "Bestellung suchen" }).click();
  await buyer.getByText(/^Verkäufer:/).waitFor();
  assert(/\/retoure\/[a-z0-9]+\.\d+\./i.test(buyer.url()), `retoure adresi ${buyer.url()}`);
  const qtySel = buyer.locator('select[aria-label$=" Menge"]').first();
  await qtySel.selectOption("1");
  await buyer.locator('select[aria-label$=" Rückgabegrund"]').first().selectOption("SIZE");
  await buyer.getByRole("button", { name: "Rücksendung anmelden" }).click();
  await buyer.getByRole("heading", { name: "Rücksendung angemeldet" }).waitFor();
  const rma = (await buyer.locator("b.mono").first().textContent()).trim();
  assert(/^R-[2-9A-HJ-NP-Z]{8}$/.test(rma), `iade kodu ${rma}`);
  await buyer.context().browser().close();
  await ap.goto(`${BASE}/admin/iadeler`);
  const rrow = ap.locator("tr", { hasText: rma });
  await rrow.getByText("Beden / ölçü").waitFor();
  await rrow.getByRole("button", { name: "Teslim alındı" }).click();
  await ap.waitForTimeout(800);
  assert((await ap.locator("tr", { hasText: rma }).count()) === 0, "iade yolda listesinde kaldı");
  await ap
    .locator("tbody tr", { hasText: "Beden / ölçü" })
    .getByRole("button", { name: "İşle" })
    .waitFor();
  await op.goto(`${BASE}/panel/iadeler`);
  await op.getByText("Son 90 gün: ürün başına iade oranı").waitFor();
  await op.locator("li", { hasText: "Beden / ölçü" }).first().waitFor();
  s.ok();

  s = step("İade kaydı ve işleme (satılabilir → stoğa dönüyor)");
  await ap.goto(`${BASE}/admin/iadeler`);
  await ap.locator("summary", { hasText: "İade kaydet" }).click();
  await ap.locator("#r-tenant").selectOption({ label: "E2E Tekstil" });
  await ap.locator("#r-sku").fill("HV-70");
  await ap.locator("#r-reason").fill("Renk farklı");
  await ap.getByRole("button", { name: "İadeyi kaydet" }).click();
  await ap.getByLabel("HV-70 durum").waitFor();
  await ap.getByLabel("HV-70 durum").selectOption("SELLABLE");
  await ap
    .locator('form:has(select[aria-label="HV-70 durum"])')
    .getByRole("button", { name: "İşle" })
    .click();
  await ap.waitForTimeout(800);
  await op.goto(`${BASE}/panel/iadeler`);
  await op.locator("tbody").getByText("Satılabilir").waitFor();
  s.ok();

  s = step("Masraf yansıtma + aylık taslak + fatura kesme + PDF");
  await ap.goto(`${BASE}/admin/faturalar`);
  await ap.getByLabel("Firma").selectOption({ label: "E2E Tekstil" });
  await ap.getByLabel("Açıklama").fill("DHL kargo masrafı");
  await ap.getByLabel("Tutar (€)").fill("18.40");
  await ap.getByRole("button", { name: "Ekle" }).click();
  await ap.getByText(/Faturalanmamış: .*DHL kargo masrafı/).waitFor();
  await ap.getByRole("button", { name: "Taslakları oluştur" }).click();
  const invRow = ap.locator("tbody tr", { hasText: "E2E Tekstil" }).first();
  await invRow.getByRole("button", { name: "Kes" }).click();
  await ap.locator("tbody tr", { hasText: "E2E Tekstil" }).first().getByText("Kesildi").waitFor();
  const pdfHref = await ap
    .locator("tbody tr", { hasText: "E2E Tekstil" })
    .first()
    .getByRole("link", { name: "PDF" })
    .getAttribute("href");
  const pdf = await ap.request.get(`${BASE}${pdfHref}`);
  assert(pdf.ok() && (await pdf.body()).subarray(0, 5).toString() === "%PDF-", "fatura PDF");
  await ap.screenshot({ path: `${SHOTS}/30-admin-invoices.png`, fullPage: true });
  s.ok();

  s = step("Müşteri faturasını görüyor; oturumsuz PDF isteği reddediliyor");
  await op.goto(`${BASE}/panel/faturalar`);
  await op.getByText(/AS-R-\d{4}-\d{5}/).waitFor();
  const own = await op.request.get(`${BASE}${pdfHref}`);
  assert(own.ok(), "müşteri kendi faturasını indiremedi");
  const anon = await (await b.newContext()).request.get(`${BASE}${pdfHref}`);
  assert(anon.status() === 401, `oturumsuz fatura ${anon.status()}`);
  const oc2 = await b.newContext({ locale: "tr-TR" });
  const other = await oc2.newPage();
  await login(other, E.other.email, E.password, E.other.secret);
  const foreign = await other.request.get(`${BASE}${pdfHref}`);
  assert(foreign.status() === 404, `başka firma faturası: ${foreign.status()}`);
  s.ok();

  s = step("E-fatura XML ve iptal faturası (Storno): asıl fatura İptal, G serisi numara");
  const xml = await ap.request.get(`${BASE}${pdfHref}?format=xml`);
  assert(xml.ok() && (await xml.text()).includes("CrossIndustryInvoice"), "e-fatura XML");
  await ap.goto(`${BASE}/admin/faturalar`);
  const kesik = ap
    .locator("tbody tr", { hasText: "E2E Tekstil" })
    .filter({ hasText: "Kesildi" })
    .first();
  const kesikNo = (await kesik.locator(".mono").first().textContent()).trim();
  await kesik.locator("summary", { hasText: "İptal faturası kes" }).click();
  await kesik.getByLabel(`${kesikNo} iptal nedeni`).fill("Palet sayısı yanlış");
  await kesik.getByRole("button", { name: "İptal faturasını kes" }).click();
  await ap.getByText(/İptal faturası kesildi/).waitFor();
  await ap
    .locator("tbody tr", { hasText: /AS-G-\d{4}-\d{5}/ })
    .first()
    .waitFor();
  await ap.locator("tbody tr", { hasText: kesikNo }).getByText("İptal", { exact: true }).waitFor();
  s.ok();

  s = step("Abonelik: müşteri fesih talebi, ekip onayı ve geri alma; ödeme bilgisi");
  await op.goto(`${BASE}/panel/abonelik`);
  await op.getByText("Banka havalesi").waitFor();
  await op.getByLabel("Aboneliğimi feshetmek istiyorum").check();
  await op.getByRole("button", { name: "Fesih talebi gönder" }).click();
  await op
    .getByText(/Fesih talebiniz .*alındı/)
    .first()
    .waitFor();
  await ap.goto(`${BASE}/admin/abonelikler`);
  const crow = ap.locator("li", { hasText: "E2E Tekstil" }).filter({ hasText: "onay bekliyor" });
  await crow.getByRole("button", { name: "Feshi onayla" }).click();
  await ap.locator("li", { hasText: "E2E Tekstil" }).filter({ hasText: "(onaylandı)" }).waitFor();
  await op.goto(`${BASE}/panel/abonelik`);
  await op.getByText(/Fesih onaylandı/).waitFor();
  await ap
    .locator("li", { hasText: "E2E Tekstil" })
    .getByRole("button", { name: "Geri al" })
    .click();
  await ap.waitForTimeout(800);
  assert((await ap.locator("li", { hasText: "(onaylandı)" }).count()) === 0, "fesih geri alınmadı");
  s.ok();

  s = step("Raporlar: ekipte servis düzeyi ve finans; müşteride maliyet dökümü ve CSV");
  await ap.goto(`${BASE}/admin/raporlar`);
  await ap.getByText("Servis düzeyi (son 90 gün, tüm müşteriler)").waitFor();
  await ap.getByText("MRR (aylık sabit ücret)").waitFor();
  await ap.getByText("Açık alacak yaşlandırma").waitFor();
  await ap.screenshot({ path: `${SHOTS}/40-admin-reports.png`, fullPage: true });
  await op.goto(`${BASE}/panel/raporlar`);
  await op.getByText(/Aylık maliyet \(12 ay toplam/).waitFor();
  await op.getByText("Depo hizmet düzeyi (son 90 gün, sizin kayıtlarınız)").waitFor();
  await op.screenshot({ path: `${SHOTS}/41-panel-reports.png`, fullPage: true });
  const rc = await op.request.get(`${BASE}/panel/raporlar/csv`);
  assert(rc.ok() && (await rc.text()).includes("toplam_net_eur"), "maliyet CSV");
  s.ok();

  s = step("Skor kartı ekipte görünüyor, partnere kapalı; cron gizli anahtarsız 401");
  await ap.goto(`${BASE}/admin/partnerler`);
  await ap.getByText("Depo Partner").waitFor();
  const pc = await b.newContext({ locale: "tr-TR" });
  const pp = await pc.newPage();
  await login(pp, E.partner.email, E.password, E.partner.secret);
  await pp.goto(`${BASE}/admin/partnerler`);
  assert(!pp.url().endsWith("/admin/partnerler"), "partner skor kartını görüyor");
  const cron = await pp.request.post(`${BASE}/api/cron/sync`, {
    headers: { Authorization: "Bearer yanlis" },
  });
  assert(cron.status() === 401, `cron ${cron.status()}`);
  s.ok();

  s = step("Web mağaza (Shopify, demo) bağlanıyor ve siparişler çekiliyor; imzasız webhook 401");
  await op.goto(`${BASE}/panel/siparisler`);
  await op
    .locator('form:has(input[value="WEBSHOP"])')
    .getByRole("button", { name: "Bağla" })
    .click();
  await op.locator("#kanal-WEBSHOP").getByText("Bağlı (demo)").waitFor();
  await op
    .locator('form:has(input[value="WEBSHOP"])')
    .getByRole("button", { name: "Siparişleri şimdi çek" })
    .click();
  await op.locator("tbody tr", { hasText: "Web mağaza (Shopify)" }).first().waitFor();
  const wh = await op.request.post(`${BASE}/api/webhooks/shopify`, {
    data: { id: 1 },
    headers: {
      "x-shopify-shop-domain": "ornek.myshopify.com",
      "x-shopify-topic": "orders/create",
      "x-shopify-hmac-sha256": "AAAA",
    },
  });
  assert(wh.status() === 401, `webhook ${wh.status()}`);
  s.ok();

  console.log("\nAşama 4 uçtan uca: TÜMÜ GEÇTİ");
} finally {
  await b.close();
}
