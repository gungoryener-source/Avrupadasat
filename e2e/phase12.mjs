// Satıcı dropship kataloğu (D2) uçtan uca: katalogda arama, kâr hesabı, mağazaya ekleme,
// sipariş → tedarikçi panelinde kargolama → sipariş kargolandı, aylık mutabakat ve CSV.
import { execFileSync } from "node:child_process";
import { assert, BASE, browser, login, seedE2E, step } from "./lib.mjs";

const E = seedE2E();
const sql = (q) =>
  execFileSync("psql", [process.env.DATABASE_URL, "-tAc", q], { encoding: "utf8" }).trim();

const b = await browser();
try {
  let s = step("Hazırlık: satış kilidi açılır (vergi no, USt-IdNr)");
  const ap = await (await b.newContext({ locale: "tr-TR" })).newPage();
  await login(ap, E.admin.email, E.password, E.admin.secret);
  await ap.goto(`${BASE}/admin/musteriler/${E.tenantId}?sekme=sirket`);
  for (const [stepName, [field, value]] of Object.entries({
    VERGI_NO: ["taxNumber", "12/345/67890"],
    UST_ID: ["vatId", "DE123456789"],
  })) {
    const form = ap.locator(`form:has(input[name="step"][value="${stepName}"])`);
    await form.locator('select[name="status"]').selectOption("TAMAM");
    await form.locator(`input[name="v_${field}"]`).fill(value);
    await form.getByRole("button", { name: "Kaydet" }).click();
    await form.getByText("Kaydedildi").waitFor();
  }
  s.ok();

  s = step("Satıcı katalogda arar, kâr hesabını görür, mağazasına ekler");
  const op = await (await b.newContext({ locale: "tr-TR" })).newPage();
  await login(op, E.owner.email, E.password, E.owner.secret);
  await op.goto(`${BASE}/panel/katalog?q=E2E+bak%C4%B1r`);
  await op.locator(".cat-card", { hasText: "E2E bakır cezve" }).click();
  await op.getByRole("heading", { name: "E2E bakır cezve" }).waitFor();
  const form = op.locator("#magazama-ekle");
  await form.getByText("19,99 €").waitFor(); // 10 € × %60 → 16 € net → 19,04 € → 19,99 €
  await form.getByLabel("Marj (% , toptan üzerine)").fill("100");
  await form.getByText("23,99 €").waitFor(); // 20 € net → 23,80 € → 23,99 €
  await form.getByRole("button", { name: "Mağazama ekle" }).click();
  await op.getByText("1 ürün mağazanıza eklendi").waitFor();
  await op.getByRole("link", { name: "DS-E2E-CZV" }).waitFor();
  const price = sql(
    `SELECT "priceCents"||'/'||quantity||'/'||"fulfillmentMode" FROM "StockItem" WHERE "tenantId"='${E.tenantId}' AND sku='DS-E2E-CZV'`,
  );
  assert(price === "2399/25/DROPSHIP", `kart ${price}`);
  s.ok();

  s = step("Elle sipariş → tedarikçi siparişi toptan fiyatla açılır, tedarikçi stoğu düşer");
  await op.goto(`${BASE}/panel/siparisler`);
  await op.locator("summary", { hasText: "Elle / B2B sipariş gir" }).click();
  await op.locator("#mo-name").fill("Max Muster");
  await op.locator("#mo-street").fill("Hauptstraße 1");
  await op.locator("#mo-zip").fill("10115");
  await op.locator("#mo-city").fill("Berlin");
  await op.getByLabel("Sipariş ürünü 1", { exact: true }).selectOption("DS-E2E-CZV");
  await op.getByLabel("Sipariş ürünü 1 adedi").fill("2");
  await op.getByLabel("Sipariş ürünü 1 birim fiyatı").fill("23,99");
  await op.getByRole("button", { name: "Siparişi oluştur" }).click();
  await op.getByText(/Sipariş oluşturuldu/).waitFor();
  const po = sql(
    `SELECT "valueCents"||'/'||d.status FROM "DropshipOrder" d JOIN "Supplier" s ON s.id=d."supplierId" WHERE s."vendorId"='${E.vendor.vendorId}' AND d."tenantId"='${E.tenantId}'`,
  );
  assert(po === "2000/OPEN", `PO ${po}`);
  const stock = sql(`SELECT stock FROM "CatalogVariant" WHERE "vendorSku"='E2E-CZV'`);
  assert(stock === "23", `tedarikçi stoğu ${stock}`);
  s.ok();

  s = step("Tedarikçi panelinde siparişi görür ve kargolar; satıcının siparişi kargolandı");
  const vp = await (await b.newContext({ locale: "tr-TR" })).newPage();
  await login(vp, E.vendor.email, E.password, E.vendor.secret);
  await vp.goto(`${BASE}/tedarikci-paneli/siparisler`);
  await vp.getByText("Max Muster").waitFor();
  await vp.getByText("E2E Tekstil San. Tic. A.Ş.").first().waitFor();
  assert((await vp.getByText("23,99").count()) === 0, "satıcı fiyatı tedarikçiye görünüyor");
  await vp.getByLabel("Kargo firması").fill("UPS");
  await vp.getByLabel("Takip numarası").fill("1Z999AA10123456784");
  await vp.getByRole("button", { name: "Gönderildi olarak işaretle" }).click();
  await vp.getByText("Gönderim kaydedildi").waitFor();
  const st = sql(
    `SELECT o.status FROM "Order" o JOIN "DropshipOrder" d ON d."orderId"=o.id JOIN "Supplier" s ON s.id=d."supplierId" WHERE s."vendorId"='${E.vendor.vendorId}' AND o."tenantId"='${E.tenantId}'`,
  );
  assert(st === "SHIPPED", `sipariş ${st}`);
  s.ok();

  s = step("Aylık mutabakat: tedarikçi ve satıcı aynı tutarı görür; CSV iner");
  const ym = new Date().toISOString().slice(0, 7);
  await vp.goto(`${BASE}/tedarikci-paneli/mutabakat?ay=${ym}`);
  await vp.getByRole("cell", { name: "E2E Tekstil San. Tic. A.Ş." }).waitFor();
  await vp.getByRole("cell", { name: "€20,00" }).waitFor();
  const csv = await vp.request.get(`${BASE}/api/mutabakat?ay=${ym}`);
  assert(csv.status() === 200 && (await csv.text()).includes("20,00"), "CSV yok");
  await op.goto(`${BASE}/panel/katalog/mutabakat?ay=${ym}`);
  await op.getByRole("cell", { name: "E2E Bakır Atölyesi" }).waitFor();
  s.ok();

  s = step("İzolasyon: diğer firma bağlantıyı görmez; tedarikçi müşteri paneline giremez");
  const xp = await (await b.newContext({ locale: "tr-TR" })).newPage();
  await login(xp, E.other.email, E.password, E.other.secret);
  await xp.goto(`${BASE}/panel/katalog?q=E2E+bak%C4%B1r`);
  await xp.locator(".cat-card", { hasText: "E2E bakır cezve" }).waitFor();
  assert(
    (await xp.locator(".cat-card .tag.ok").count()) === 0,
    "diğer firmada 'Mağazada' görünüyor",
  );
  const xm = await xp.request.get(`${BASE}/api/mutabakat?ay=${ym}`);
  assert(!(await xm.text()).includes("E2E Bakır"), "diğer firma mutabakatı görüyor");
  await vp.goto(`${BASE}/panel/katalog`);
  assert(!vp.url().includes("/panel/katalog"), "tedarikçi müşteri paneline girdi");
  s.ok();

  console.log("\nSatıcı dropship kataloğu uçtan uca: GEÇTİ");
} catch (e) {
  console.error("\n", e);
  process.exitCode = 1;
} finally {
  await b.close();
}
