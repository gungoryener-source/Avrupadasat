// Faz 7 uçtan uca: yeni rehberler ve ara CTA, vaka sayfası yokken 404, reklam sayfası
// A/B varyantının talebe ve huniye bağlanması, katalog feed'i (müşteri, kiracı kapsamı).
import { assert, BASE, browser, login, seedE2E, step } from "./lib.mjs";

const E = seedE2E();
const run = Date.now();
const company = `E2E Varyant ${run}`;

const b = await browser();
try {
  const vp = await (await b.newContext({ locale: "tr-TR" })).newPage();

  let s = step("Yeni rehberler: fiyat tablosu koddan, ara CTA, JSON-LD");
  await vp.goto(`${BASE}/`);
  await vp.getByRole("dialog", { name: "Çerez tercihleriniz" }).waitFor();
  await vp.getByRole("button", { name: "Reddet" }).click();
  for (const slug of ["almanyada-depo-fiyatlari", "almanya-gumruk-vergisi-hesaplama"]) {
    const r = await vp.goto(`${BASE}/rehber/${slug}`);
    assert(r.ok(), `${slug} açılmıyor`);
    assert((await vp.locator("h1").count()) === 1, "tek H1 yok");
    assert(await vp.locator('script[type="application/ld+json"]').count(), "JSON-LD yok");
  }
  await vp.goto(`${BASE}/rehber/almanyada-depo-fiyatlari`);
  await vp.getByRole("cell", { name: "palet / ay" }).waitFor();
  await vp.goto(`${BASE}/rehber/almanyada-sirket-kurma-maliyeti`);
  await vp.locator("aside.mid-cta").waitFor();
  s.ok();

  s = step("Vaka çalışması yokken /basari-hikayeleri 404 ve site haritasında yok");
  const cs = await vp.goto(`${BASE}/basari-hikayeleri`);
  assert(cs.status() === 404, "boş vaka sayfası yayında");
  const sm = await (await vp.request.get(`${BASE}/sitemap.xml`)).text();
  assert(!sm.includes("basari-hikayeleri"), "boş vaka sayfası site haritasında");
  assert(
    sm.includes("/gorusme-planla") && sm.includes("almanyada-depo-fiyatlari"),
    "yeni sayfalar haritada yok",
  );
  s.ok();

  s = step("Reklam sayfası ?v=b → talep varyantla kaydedilir, huni tablosunda görünür");
  await vp.goto(`${BASE}/lp/almanyada-depo?v=b&utm_source=google&utm_campaign=e2e-lp-${run}`);
  const f = vp.locator("#lp-almanyada-depo");
  assert(
    (await f.locator('input[name="landingVariant"]').getAttribute("value")) === "almanyada-depo:b",
    "varyant alanı yok",
  );
  await f.getByLabel("Firma adı").fill(company);
  await f.getByLabel("E-posta", { exact: true }).fill(`e2e-lp-${run}@firma.test`);
  await f.getByLabel("Telefon (WhatsApp)").fill("+90 212 000 00 00");
  await f.getByLabel("Ürün kategorisi").selectOption("mobilya");
  await f.locator("input[name=consentKvkk]").check();
  await f.getByRole("button", { name: "Ücretsiz raporumu iste" }).click();
  await vp.getByText("Talebiniz alındı").waitFor();
  const ap = await (await b.newContext({ locale: "tr-TR" })).newPage();
  await login(ap, E.admin.email, E.password, E.admin.secret);
  await ap.goto(`${BASE}/admin/raporlar/satis?gun=30`);
  await ap.getByRole("cell", { name: "almanyada-depo:b" }).waitFor();
  s.ok();

  s = step("Katalog feed'i: geçersiz şablon reddedilir; TSV başlığı; eksikler listelenir");
  const op = await (await b.newContext({ locale: "tr-TR" })).newPage();
  await login(op, E.owner.email, E.password, E.owner.secret);
  await op.goto(`${BASE}/panel/stok/katalog?link=${encodeURIComponent("http://x.de/{sku}")}`);
  await op.getByText("https ile başlamalı").waitFor();
  await op.goto(`${BASE}/panel/stok/katalog?link=${encodeURIComponent("https://shop.de/p/{sku}")}`);
  await op.getByText(/Feed'e giren ürün: \d+/).waitFor();
  const tsv = await op.request.get(
    `${BASE}/panel/stok/katalog/indir?link=${encodeURIComponent("https://shop.de/p/{sku}")}&bicim=tsv`,
  );
  assert(tsv.ok() && (await tsv.text()).startsWith("id\ttitle\tdescription"), "TSV yok");
  const xml = await op.request.get(
    `${BASE}/panel/stok/katalog/indir?link=${encodeURIComponent("https://shop.de/p/{sku}")}&bicim=xml`,
  );
  assert((await xml.text()).includes("xmlns:g="), "XML yok");
  const anon = await vp.request.get(
    `${BASE}/panel/stok/katalog/indir?link=${encodeURIComponent("https://shop.de/p/{sku}")}`,
    { maxRedirects: 0 },
  );
  assert(anon.status() !== 200 || !(await anon.text()).startsWith("id\t"), "oturumsuz feed iniyor");
  s.ok();

  console.log("\nFaz 7 uçtan uca: GEÇTİ");
} catch (e) {
  console.error("\n", e);
  process.exitCode = 1;
} finally {
  await b.close();
}
