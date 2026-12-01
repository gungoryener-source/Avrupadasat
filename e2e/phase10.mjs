// Dropshipping uçtan uca: tedarikçi ekleme (bağlantı bir kez), ürünü dropship yapma, elle
// sipariş → tedarikçi siparişi, tedarikçi portalında gönderim, erişimi kapatma.
import { execFileSync } from "node:child_process";
import { assert, BASE, browser, login, seedE2E, step } from "./lib.mjs";

const E = seedE2E();
const run = Date.now();
const sku = `DS-E2E-${run}`;
const sql = (q) =>
  execFileSync("psql", [process.env.DATABASE_URL, "-tAc", q], { encoding: "utf8" }).trim();

const b = await browser();
try {
  let s = step("Hazırlık: satış kilidi açılır; tedarikçiden gelecek ürün kartı");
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
  sql(
    `INSERT INTO "StockItem"(id,"tenantId",sku,name,quantity,"updatedAt") VALUES ('e2e-${run}','${E.tenantId}','${sku}','E2E Halı',0,now())`,
  );
  s.ok();

  s = step("Müşteri tedarikçi ekler; portal bağlantısı bir kez gösterilir");
  const op = await (await b.newContext({ locale: "tr-TR" })).newPage();
  await login(op, E.owner.email, E.password, E.owner.secret);
  await op.goto(`${BASE}/panel/tedarikciler`);
  await op.getByLabel("Tedarikçi adı").fill(`Uşak Halı ${run}`);
  await op.getByLabel("Sipariş e-postası").fill(`siparis-${run}@usak.test`);
  await op.getByRole("button", { name: "Tedarikçi ekle" }).click();
  const portal = (await op.locator(".alert-info a").first().getAttribute("href")).replace(
    /^https?:\/\/[^/]+/,
    BASE,
  );
  assert(portal.includes("/tedarikci/"), "portal bağlantısı yok");
  s.ok();

  s = step("Ürün dropship yapılır; elle sipariş tedarikçi siparişine dönüşür");
  await op.goto(`${BASE}/panel/stok/urun/e2e-${run}`);
  await op.getByLabel("Gönderim").selectOption("DROPSHIP");
  await op.getByLabel("Tedarikçi", { exact: true }).selectOption({ label: `Uşak Halı ${run}` });
  await op.getByLabel("Tedarikçi ürün kodu").fill("UH-77");
  await op.getByRole("button", { name: "Kaydet" }).first().click();
  await op.getByText("Kaydedildi.").waitFor();
  await op.goto(`${BASE}/panel/siparisler`);
  await op.locator("summary", { hasText: "Elle / B2B sipariş gir" }).click();
  await op.locator("#mo-name").fill("Max Muster");
  await op.locator("#mo-street").fill("Hauptstraße 1");
  await op.locator("#mo-zip").fill("10115");
  await op.locator("#mo-city").fill("Berlin");
  await op.getByLabel("Sipariş ürünü 1", { exact: true }).selectOption(sku);
  await op.getByLabel("Sipariş ürünü 1 adedi").fill("1");
  await op.getByLabel("Sipariş ürünü 1 birim fiyatı").fill("120");
  await op.getByRole("button", { name: "Siparişi oluştur" }).click();
  await op.getByText(/Sipariş oluşturuldu/).waitFor();
  await op.goto(`${BASE}/panel/tedarikciler`);
  await op
    .getByRole("cell", { name: `Uşak Halı ${run}` })
    .first()
    .waitFor();
  s.ok();

  s = step("Tedarikçi portalı: alıcı adresi, gümrük notu; gönderim kaydı → sipariş kargolandı");
  const sp = await (await b.newContext({ locale: "tr-TR" })).newPage();
  const res = await sp.goto(portal);
  assert(res.headers()["referrer-policy"] === "no-referrer", "portalda referrer koruması yok");
  await sp.getByText("Max Muster").waitFor();
  await sp.getByText("UH-77").waitFor();
  await sp
    .getByText(/IOSS|gümrük beyanı/)
    .first()
    .waitFor();
  await sp.getByLabel("Kargo firması").fill("UPS");
  await sp.getByLabel("Takip numarası").fill("1Z999AA10123456784");
  await sp.getByRole("button", { name: "Gönderildi olarak işaretle" }).click();
  await sp.getByText("Gönderim kaydedildi").waitFor();
  const st = sql(
    `SELECT o.status FROM "Order" o JOIN "DropshipOrder" d ON d."orderId"=o.id JOIN "Supplier" s ON s.id=d."supplierId" WHERE s.name='Uşak Halı ${run}'`,
  );
  assert(st === "SHIPPED", `sipariş durumu ${st}`);
  s.ok();

  s = step("Erişim kapatılınca portal bağlantısı geçersiz; yanlış bağlantı geçersiz");
  const row = op.locator("tr", { hasText: `Uşak Halı ${run}` });
  await row.getByRole("button", { name: "Erişimi kapat" }).click();
  await row.getByText("Kapalı").waitFor();
  await sp.goto(portal);
  await sp.getByText("Bağlantı geçersiz").waitFor();
  await sp.goto(`${BASE}/tedarikci/yanlis-baglanti`);
  await sp.getByText("Bağlantı geçersiz").waitFor();
  s.ok();

  console.log("\nDropshipping uçtan uca: GEÇTİ");
} catch (e) {
  console.error("\n", e);
  process.exitCode = 1;
} finally {
  await b.close();
}
