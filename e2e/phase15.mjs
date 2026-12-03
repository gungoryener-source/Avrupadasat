// Ana sayfa dropshipping bölümü ve vitrin (D5–D6): onaylı ürünler otomatik görünür; toptan fiyat
// yalnız giriş yapmış satıcıya; mağazadaki ürün için "Shop'ta gör"; /dropshipping ve sitemap.
import { assert, BASE, browser, login, seedE2E, step } from "./lib.mjs";

const E = seedE2E();
const b = await browser();
try {
  let s = step("Ziyaretçi: ana sayfada tanıtım ve vitrin; toptan fiyat gizli, Shop bağlantısı");
  const vp = await (await b.newContext({ locale: "tr-TR" })).newPage();
  await vp.goto(`${BASE}/`);
  const reddet = vp.getByRole("button", { name: "Reddet" });
  if (await reddet.count()) await reddet.first().click();
  await vp.getByRole("heading", { name: /Stok tutmadan satın/ }).waitFor();
  const card = vp.locator(".showcase__card", { hasText: "E2E bakır cezve" });
  await card.waitFor();
  await card.getByText("Toptan fiyat satıcı girişinde").waitFor();
  assert((await card.getByText(/Toptan: /).count()) === 0, "toptan fiyat ziyaretçiye görünüyor");
  await card.getByRole("link", { name: "Shop'ta gör" }).waitFor();
  const api = await vp.request.get(`${BASE}/api/vitrin`);
  assert(
    !JSON.stringify(await api.json()).includes("wholesaleCents"),
    "API toptan fiyatı sızdırıyor",
  );
  s.ok();

  s = step("Satıcı girişliyken vitrinde toptan fiyat ve 'Mağazama ekle'");
  const op = await (await b.newContext({ locale: "tr-TR" })).newPage();
  await login(op, E.owner.email, E.password, E.owner.secret);
  await op.goto(`${BASE}/`);
  const c2 = op.locator(".showcase__card", { hasText: "E2E bakır cezve" });
  await c2.getByText(/Toptan: €?\s?10,00|Toptan: 10,00/).waitFor();
  await c2.getByRole("link", { name: "Mağazama ekle" }).click();
  await op.waitForURL(/\/panel\/katalog\//);
  s.ok();

  s = step("/dropshipping sayfası, menü bağlantısı ve sitemap");
  await vp.goto(`${BASE}/dropshipping`);
  await vp.getByRole("heading", { name: /Stok tutmadan Avrupa/ }).waitFor();
  await vp.locator("#ds-vitrin .showcase__card").first().waitFor();
  assert(
    (await vp.locator('nav[aria-label="Ana menü"] a[href="/dropshipping"]').count()) === 1,
    "menüde yok",
  );
  const sm = await (await vp.request.get(`${BASE}/sitemap.xml`)).text();
  assert(
    sm.includes("/dropshipping") && sm.includes("/tedarikci-ol"),
    "sitemap'te dropshipping yok",
  );
  assert(sm.includes("/shop/p/e2e-bakir-cezve"), "sitemap'te mağaza ürünü yok");
  s.ok();

  console.log("\nDropshipping tanıtım ve vitrin uçtan uca: GEÇTİ");
} catch (e) {
  console.error("\n", e);
  process.exitCode = 1;
} finally {
  await b.close();
}
