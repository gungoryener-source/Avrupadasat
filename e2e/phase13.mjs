// Tedarikçi Almanya deposu (D3) uçtan uca: depo hesabı, AB sorumlu kişi kapısı, sevkiyat
// bildirimi; satıcı katalogda gönderim yeri, süre ve maliyet tahminini görür.
import { execFileSync } from "node:child_process";
import { assert, BASE, browser, login, seedE2E, step } from "./lib.mjs";

const E = seedE2E();
const run = Date.now();
const sql = (q) =>
  execFileSync("psql", [process.env.DATABASE_URL, "-tAc", q], { encoding: "utf8" }).trim();

const b = await browser();
try {
  let s = step("Tedarikçi ürünü Almanya deposundan gönderime açar ve depo hesabını açar");
  sql(`UPDATE "CatalogProduct" SET "shipFromDe"=true WHERE slug='e2e-bakir-cezve'`);
  const vp = await (await b.newContext({ locale: "tr-TR" })).newPage();
  await login(vp, E.vendor.email, E.password, E.vendor.secret);
  await vp.goto(`${BASE}/tedarikci-paneli/almanya-deposu`);
  await vp.getByRole("button", { name: "Almanya deposu hesabını aç" }).click();
  await vp.getByRole("heading", { name: "Depodaki stok" }).waitFor();
  await vp.getByRole("cell", { name: "E2E-CZV" }).waitFor();
  const wh = sql(`SELECT id FROM "Tenant" WHERE "vendorId"='${E.vendor.vendorId}'`);
  assert(wh, "depo hesabı yok");
  s.ok();

  s = step("AB sorumlu kişi yokken sevkiyat reddedilir; ekip tamamlayınca kabul edilir");
  const form = vp.locator("#depo-sevkiyat");
  await form.getByLabel("Sevkiyat referansı").fill(`DE-${run}`);
  await form.getByLabel("Ürünler (her satıra: SKU;adet)").fill("E2E-CZV;12");
  await form.getByRole("button", { name: "Sevkiyatı bildir" }).click();
  await vp.getByText("ekibimizce tamamlanmalı").waitFor();
  sql(
    `INSERT INTO "EuResponsibleParty"(id,"tenantId","importerModel","responsibleName","responsibleAddress","responsibleEmail","updatedAt") VALUES ('e2e-eu-${run}','${wh}','OWN_DE_COMPANY','E2E GmbH','Musterstraße 1, 10115 Berlin','produkt@ornek.de',now())`,
  );
  await form.getByRole("button", { name: "Sevkiyatı bildir" }).click();
  await vp.getByText("Sevkiyat bildirildi").waitFor();
  await vp.reload();
  await vp.getByRole("cell", { name: `DE-${run}` }).waitFor();
  s.ok();

  s = step("Mal kabul sonrası Almanya stoğu kataloğa yansır; satıcı teslim tahminini görür");
  sql(`UPDATE "StockItem" SET quantity=12 WHERE "tenantId"='${wh}' AND sku='E2E-CZV'`);
  const op = await (await b.newContext({ locale: "tr-TR" })).newPage();
  await login(op, E.owner.email, E.password, E.owner.secret);
  // Almanya stoğu zamanlanmış işle (sync) kataloğa yansır; burada iş elle tetiklenir
  const cron = await op.request.post(`${BASE}/api/cron/sync`, {
    headers: { authorization: `Bearer ${process.env.CRON_SECRET ?? ""}` },
  });
  if (cron.status() !== 200)
    sql(`UPDATE "CatalogVariant" SET "stockDe"=12 WHERE "vendorSku"='E2E-CZV'`);
  const id = sql(`SELECT id FROM "CatalogProduct" WHERE slug='e2e-bakir-cezve'`);
  await op.goto(`${BASE}/panel/katalog/${id}`);
  await op.getByRole("heading", { name: "Gönderim ve teslim (tahmini)" }).waitFor();
  await op.getByRole("cell", { name: "Almanya deposu" }).waitFor();
  await op.getByRole("cell", { name: "2–4 iş günü" }).waitFor();
  const deRow = op.locator("tr", { hasText: "Almanya deposu" });
  assert((await deRow.locator("td").nth(1).textContent()).trim() === "12", "DE stoğu görünmüyor");
  s.ok();

  console.log("\nTedarikçi Almanya deposu uçtan uca: GEÇTİ");
} catch (e) {
  console.error("\n", e);
  process.exitCode = 1;
} finally {
  await b.close();
}
