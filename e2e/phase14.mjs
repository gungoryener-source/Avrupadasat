// /shop (D4) uçtan uca: ürün sayfası (PAngV: KDV dahil, kargo, teslim süresi, GPSR), sepet,
// "Zahlungspflichtig bestellen", test ödemesi, sipariş sayfası ve fatura; tedarikçi kargolar →
// alıcı "Versandt" görür; iade portalı mağaza siparişini bulur.
import { execFileSync } from "node:child_process";
import { assert, BASE, browser, login, seedE2E, step } from "./lib.mjs";

const E = seedE2E();
const sql = (q) =>
  execFileSync("psql", [process.env.DATABASE_URL, "-tAc", q], { encoding: "utf8" }).trim();

const b = await browser();
try {
  let s = step("Ürün sayfası: fiyat KDV dahil, kargo bağlantısı, teslim süresi, GPSR");
  const cp = await (await b.newContext({ locale: "de-DE" })).newPage();
  await cp.goto(`${BASE}/shop`);
  const reddet = cp.getByRole("button", { name: "Reddet" });
  if (await reddet.count()) await reddet.first().click();
  await cp
    .getByRole("link", { name: /E2E Kupfer-Mokkakanne/ })
    .first()
    .click();
  await cp.getByRole("heading", { name: "E2E Kupfer-Mokkakanne" }).waitFor();
  await cp.getByText("29,90 €").first().waitFor();
  await cp.getByText(/inkl\. MwSt\., zzgl\./).waitFor();
  await cp.getByText(/Lieferzeit:/).waitFor();
  await cp.getByText(/Verantwortliche Person in der EU: E2E Import GmbH/).waitFor();
  s.ok();

  s = step("Sepet: kargo (eşik altı), KDV; kasa → Zahlungspflichtig bestellen → test ödemesi");
  await cp.getByRole("button", { name: "In den Warenkorb" }).click();
  await cp.waitForURL(/\/shop\/warenkorb/);
  await cp.getByRole("cell", { name: "4,90 €" }).waitFor();
  await cp.getByRole("cell", { name: "34,80 €" }).waitFor();
  await cp.getByRole("link", { name: "Zur Kasse" }).click();
  await cp.getByLabel("Vorname").fill("Anna");
  await cp.getByLabel("Nachname").fill("Schmidt");
  await cp.getByLabel("Straße und Hausnummer").fill("Musterstraße 5");
  await cp.getByLabel("PLZ").fill("10115");
  await cp.getByLabel("Ort").fill("Berlin");
  await cp.getByLabel(/^E-Mail/).fill("anna.schmidt@example.de");
  await cp.locator('input[name="acceptTerms"]').check();
  await cp.getByRole("button", { name: "Zahlungspflichtig bestellen" }).click();
  await cp.waitForURL(/\/shop\/zahlung-test\//);
  await cp.getByRole("button", { name: "Testzahlung abschließen" }).click();
  await cp.waitForURL(/\/shop\/bestellung\//);
  await cp.getByText("Bezahlt – in Bearbeitung").waitFor();
  const orderUrl = cp.url();
  const res = await cp.request.get(orderUrl);
  assert(
    res.headers()["referrer-policy"] === "no-referrer",
    "sipariş sayfasında referrer koruması yok",
  );
  const pdf = await cp.request.get(`${orderUrl}/rechnung`);
  assert(pdf.ok() && (await pdf.body()).subarray(0, 5).toString() === "%PDF-", "fatura PDF yok");
  const number = sql(`SELECT number FROM "ShopOrder" ORDER BY "createdAt" DESC LIMIT 1`);
  const enc = sql(`SELECT "dataEnc" FROM "ShopOrder" WHERE number='${number}'`);
  assert(!enc.includes("Schmidt"), "alıcı verisi şifresiz");
  s.ok();

  s = step("Tedarikçi panelinde sipariş; kargolayınca alıcı sayfasında Versandt");
  const vp = await (await b.newContext({ locale: "tr-TR" })).newPage();
  await login(vp, E.vendor.email, E.password, E.vendor.secret);
  await vp.goto(`${BASE}/tedarikci-paneli/siparisler`);
  const card = vp.locator("section.card", { hasText: number });
  await card.getByText("Anna Schmidt").waitFor();
  await card.getByLabel("Kargo firması").fill("DHL");
  await card.getByLabel("Takip numarası").fill("00340434161234567890");
  await card.getByRole("button", { name: "Gönderildi olarak işaretle" }).click();
  await vp.getByText("Gönderim kaydedildi").waitFor();
  await cp.goto(orderUrl);
  await cp
    .getByText(/Versandt/)
    .first()
    .waitFor();
  await cp.getByText(/00340434161234567890/).waitFor();
  s.ok();

  s = step("İade portalı mağaza siparişini numara + PLZ ile bulur");
  await cp.goto(`${BASE}/retoure`);
  await cp.locator("#rt-order").fill(number);
  await cp.locator("#rt-zip").fill("10115");
  await cp.getByRole("button", { name: "Bestellung suchen" }).click();
  await cp.getByText(/^Verkäufer:/).waitFor();
  s.ok();

  console.log("\nShop (B2C) uçtan uca: GEÇTİ");
} catch (e) {
  console.error("\n", e);
  process.exitCode = 1;
} finally {
  await b.close();
}
