// Faz 8 uçtan uca: kanal stok senkronu (cron), müşteri ayarları (tampon), listeleme hazırlığı,
// ekip senkron panosu ve iş ortağının yalnız atandığı firmaları görmesi.
import { execFileSync } from "node:child_process";
import { assert, BASE, browser, login, seedE2E, step } from "./lib.mjs";

const E = seedE2E();
const sql = (q) =>
  execFileSync("psql", [process.env.DATABASE_URL, "-tAc", q], { encoding: "utf8" }).trim();

const b = await browser();
try {
  let s = step(
    "Hazırlık: ekip vergi no ve USt-IdNr girer (satış kilidi açılır), Amazon (demo) bağlı",
  );
  const ap = await (await b.newContext({ locale: "tr-TR" })).newPage();
  await login(ap, E.admin.email, E.password, E.admin.secret);
  await ap.goto(`${BASE}/admin/musteriler/${E.tenantId}?sekme=sirket`);
  for (const [stepName, [field, value]] of Object.entries({
    VERGI_NO: ["taxNumber", "12/345/67890"],
    UST_ID: ["vatId", "DE123456789"],
  })) {
    const form = ap.locator(`form:has(input[name="step"][value="${stepName}"])`);
    await form.locator('select[name="status"]').selectOption("TAMAM");
    const input = form.locator(`input[name="v_${field}"]`);
    await input.waitFor();
    await input.fill(value);
    await form.getByRole("button", { name: "Kaydet" }).click();
    await form.getByText("Kaydedildi").waitFor();
  }
  sql(
    `INSERT INTO "MarketplaceConnection"(id,"tenantId",channel,mode,status) VALUES ('e2e-mc-${Date.now()}','${E.tenantId}','AMAZON','mock','ACTIVE') ON CONFLICT ("tenantId",channel) DO UPDATE SET status='ACTIVE', "failCount"=0, "nextAttemptAt"=NULL`,
  );
  s.ok();

  s = step("Cron senkronu stok gönderir; gizli anahtarsız 401");
  const deny = await fetch(`${BASE}/api/cron/sync`, { method: "POST" });
  assert(deny.status === 401, "anahtarsız cron çalıştı");
  const r = await fetch(`${BASE}/api/cron/sync`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
  });
  const j = await r.json();
  const mine = j.stock.find((x) => x.tenantId === E.tenantId);
  assert(mine?.ok === true, `stok gönderilmedi: ${JSON.stringify(mine)}`);
  s.ok();

  s = step("Müşteri: stok güncellemesi zamanı, tampon ayarı, listeleme hazırlığı");
  const op = await (await b.newContext({ locale: "tr-TR" })).newPage();
  await login(op, E.owner.email, E.password, E.owner.secret);
  await op.goto(`${BASE}/panel/pazaryerleri`);
  await op.getByText(/Listelemeye hazır olmayan ürünler: \d+ \/ \d+/).waitFor();
  const card = op.locator("form", { has: op.locator('input[name="channel"][value="AMAZON"]') });
  await card.getByLabel(/Güvenlik tamponu/).fill("2");
  await card.getByRole("button", { name: "Kaydet" }).click();
  await op.waitForTimeout(1000);
  await op.reload();
  assert((await card.getByLabel(/Güvenlik tamponu/).inputValue()) === "2", "tampon kaydedilmedi");
  assert(
    sql(
      `SELECT "stockBufferUnits" FROM "MarketplaceConnection" WHERE "tenantId"='${E.tenantId}' AND channel='AMAZON'`,
    ) === "2",
    "veritabanında tampon yok",
  );
  s.ok();

  s = step("Ekip panosu; iş ortağı yalnız atandığı firmayı görür");
  await ap.goto(`${BASE}/admin/kanallar`);
  await ap.getByRole("heading", { name: "Kanal senkron panosu" }).waitFor();
  const otherName = sql(`SELECT name FROM "Tenant" WHERE id='${E.otherTenantId}'`);
  sql(
    `INSERT INTO "MarketplaceConnection"(id,"tenantId",channel,mode,status) VALUES ('e2e-mc2-${Date.now()}','${E.otherTenantId}','EBAY','mock','ACTIVE') ON CONFLICT ("tenantId",channel) DO NOTHING`,
  );
  await ap.reload();
  await ap.getByRole("link", { name: otherName }).first().waitFor();
  const pp = await (await b.newContext({ locale: "tr-TR" })).newPage();
  await login(pp, E.partner.email, E.password, E.partner.secret);
  await pp.goto(`${BASE}/admin/kanallar`);
  await pp.getByRole("heading", { name: "Kanal senkron panosu" }).waitFor();
  assert(
    (await pp.getByRole("link", { name: otherName }).count()) === 0,
    "iş ortağı başka firmayı görüyor",
  );
  s.ok();

  console.log("\nFaz 8 uçtan uca: GEÇTİ");
} catch (e) {
  console.error("\n", e);
  process.exitCode = 1;
} finally {
  await b.close();
}
