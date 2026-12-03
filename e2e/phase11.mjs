// Dropship tedarikçi (D1) uçtan uca: başvuru → ekip onayı → davet → şifre + 2FA → ürün + görsel
// → onaya gönder → ekip onayı → herkese açık görsel; başka tedarikçinin ürününe erişim yok.
import { execFileSync } from "node:child_process";
import { crc32, deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { assert, BASE, browser, login, runWorkerUntil, seedE2E, setup2fa, step } from "./lib.mjs";

const E = seedE2E();
const run = Date.now();
const email = `tedarikci-${run}@ornek.de`;
const sql = (q) =>
  execFileSync("psql", [process.env.DATABASE_URL, "-tAc", q], { encoding: "utf8" }).trim();

function png() {
  const chunk = (t, d) => {
    const l = Buffer.alloc(4);
    l.writeUInt32BE(d.length);
    const td = Buffer.concat([Buffer.from(t), d]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc32(td));
    return Buffer.concat([l, td, c]);
  };
  const h = Buffer.alloc(13);
  h.writeUInt32BE(8, 0);
  h.writeUInt32BE(8, 4);
  h[8] = 8;
  h[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(24, 200)]);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", h),
    chunk("IDAT", deflateSync(Buffer.concat(Array(8).fill(row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const imgPath = `/tmp/e2e-urun-${run}.png`;
writeFileSync(imgPath, png());

const b = await browser();
try {
  let s = step("Tedarikçi başvurusu (/tedarikci-ol)");
  const vp = await (await b.newContext({ locale: "tr-TR" })).newPage();
  await vp.goto(`${BASE}/tedarikci-ol`);
  const reddet = vp.getByRole("button", { name: "Reddet" });
  if (await reddet.count()) await reddet.first().click();
  await vp.getByLabel("Firma / marka adı").fill(`E2E Halı ${run}`);
  await vp.getByLabel("Ticaret unvanı").fill(`E2E Halı ${run} Ltd. Şti.`);
  await vp.getByLabel("Şehir").fill("Uşak");
  await vp.getByLabel("Yetkili adı soyadı").fill("Murat Test");
  await vp.getByLabel("E-posta").fill(email);
  await vp.getByLabel("Telefon").fill("+90 276 000 00 00");
  await vp.locator('input[name="consentKvkk"]').check();
  await vp.locator('input[name="consentTerms"]').check();
  await vp.getByRole("button", { name: "Tedarikçi başvurusu yap" }).click();
  await vp.getByText("Başvurunuz alındı").waitFor();
  const vendorId = sql(`SELECT id FROM "Vendor" WHERE email='${email}'`);
  assert(vendorId, "tedarikçi kaydı yok");
  s.ok();

  s = step("Ekip başvuruyu onaylar; davet e-postası gider");
  const ap = await (await b.newContext({ locale: "tr-TR" })).newPage();
  await login(ap, E.admin.email, E.password, E.admin.secret);
  await ap.goto(`${BASE}/admin/tedarikciler?durum=APPLIED`);
  await ap.getByRole("link", { name: `E2E Halı ${run}` }).click();
  await ap.getByRole("button", { name: "Onayla ve davet gönder" }).click();
  await ap.getByText("Durum güncellendi").waitFor();
  const m = await runWorkerUntil(
    new RegExp(
      `Tedarikçi hesabınız onaylandı → ${email.replace(/[.]/g, "\\.")} \\| (\\S+/sifre/\\S+)`,
    ),
  );
  const invite = m[1].replace(/^https?:\/\/[^/]+/, BASE);
  s.ok();

  s = step("Tedarikçi şifre belirler, 2FA kurar, tedarikçi paneline düşer");
  await vp.goto(invite);
  await vp.getByLabel("Yeni şifre", { exact: true }).fill("Kilim ihracat 2027");
  await vp.getByLabel("Yeni şifre (tekrar)").fill("Kilim ihracat 2027");
  await vp.getByRole("button", { name: "Şifreyi kaydet" }).click();
  await vp.waitForURL(/\/giris\?sifre=ok/);
  await vp.getByLabel("E-posta").fill(email);
  await vp.getByLabel("Şifre").fill("Kilim ihracat 2027");
  await vp.getByRole("button", { name: "Giriş yap" }).click();
  await vp.waitForURL(/\/hesap\/2fa/);
  await setup2fa(vp);
  await vp.waitForURL(`${BASE}/tedarikci-paneli`);
  await vp.getByRole("heading", { name: "Hoş geldiniz" }).waitFor();
  await vp.goto(`${BASE}/panel`);
  assert(!vp.url().endsWith("/panel"), "tedarikçi müşteri paneline girdi");
  await vp.goto(`${BASE}/admin`);
  assert(!vp.url().endsWith("/admin"), "tedarikçi ekip paneline girdi");
  s.ok();

  s = step("Ürün ekler (iki varyant), görsel yükler, onaya gönderir");
  await vp.goto(`${BASE}/tedarikci-paneli/urunler/yeni`);
  await vp.getByLabel("Ürün adı (Türkçe)").fill(`E2E kilim ${run}`);
  await vp.getByLabel(/Açıklama \(Türkçe/).fill("El dokuma yün kilim, 120x180 cm, doğal boya.");
  await vp.getByLabel("Kategori").selectOption("tekstil");
  await vp
    .getByLabel("Üretici: unvan, posta adresi, e-posta")
    .fill("E2E Halı Ltd. Şti., Uşak, Türkiye");
  await vp.locator('input[name="v0_vendorSku"]').fill(`E2E-${run}-K`);
  await vp.locator('input[name="v0_wholesale"]').fill("49,00");
  await vp.locator('input[name="v0_rrp"]').fill("149,00");
  await vp.locator('input[name="v0_stock"]').fill("5");
  await vp.locator('input[name="v0_weightGrams"]').fill("2400");
  await vp.getByRole("button", { name: "+ Varyant ekle" }).click();
  await vp.locator('input[name="v1_vendorSku"]').fill(`E2E-${run}-L`);
  // Toptan fiyat önerilenin net tutarından yüksek → hata
  await vp.locator('input[name="v1_wholesale"]').fill("140,00");
  await vp.locator('input[name="v1_rrp"]').fill("149,00");
  await vp.locator('input[name="v1_stock"]').fill("3");
  await vp.locator('input[name="v1_weightGrams"]').fill("2400");
  await vp.getByRole("button", { name: "Taslak olarak kaydet" }).click();
  await vp.getByText(/Varyant 2 · Toptan fiyat/).waitFor();
  await vp.locator('input[name="v1_wholesale"]').fill("49,00");
  await vp.getByRole("button", { name: "Taslak olarak kaydet" }).click();
  await vp.waitForURL(/\/tedarikci-paneli\/urunler\/[^/?]+\?ok=/).catch(async (e) => {
    throw new Error(`kayıt olmadı: ${await vp.locator(".alert-err").allTextContents()} ${e}`);
  });
  const productUrl = vp.url().split("?")[0];
  const productId = productUrl.split("/").pop();
  await vp.getByRole("button", { name: "Onaya gönder" }).click();
  await vp.getByText("En az bir görsel yükleyin").waitFor();
  await vp.locator('input[name="image"]').setInputFiles(imgPath);
  await vp.getByRole("button", { name: "Yükle" }).click();
  await vp.getByText("Görsel eklendi").waitFor();
  const priv = await vp.request.get(`${BASE}/api/katalog-gorsel/${productId}/0`);
  assert(priv.status() === 200, "sahibi görseli göremiyor");
  const anon = await (
    await b.newContext()
  ).request.get(`${BASE}/api/katalog-gorsel/${productId}/0`);
  assert(anon.status() === 404, "onaysız ürün görseli herkese açık");
  await vp.getByRole("button", { name: "Onaya gönder" }).click();
  await vp.getByText("Ürün ekip onayına gönderildi").waitFor();
  s.ok();

  s = step("Ekip kuyrukta görür, düzeltme ister; tedarikçi notu görür");
  await ap.goto(`${BASE}/admin/katalog`);
  await ap.getByRole("link", { name: `E2E kilim ${run}` }).click();
  await ap.getByLabel("Düzeltme notu").fill("İkinci görsel olarak ürünün arka yüzünü ekleyin.");
  await ap.getByRole("button", { name: "Düzeltme iste" }).click();
  await ap.getByText("Karar kaydedildi").waitFor();
  await vp.goto(productUrl);
  await vp.getByText("arka yüzünü ekleyin").waitFor();
  await vp.getByRole("button", { name: "Onaya gönder" }).click();
  await vp.getByText("Ürün ekip onayına gönderildi").waitFor();
  s.ok();

  s = step("Ekip onaylar: ürün yayında, görsel herkese açık");
  await ap.goto(`${BASE}/admin/katalog/${productId}`);
  await ap.getByRole("button", { name: "Onayla ve yayına al" }).click();
  await ap.getByText("Ürün yayına alındı").waitFor();
  const pub = await (await b.newContext()).request.get(`${BASE}/api/katalog-gorsel/${productId}/0`);
  assert(pub.status() === 200, "yayındaki görsel açık değil");
  assert(/public/.test(pub.headers()["cache-control"] ?? ""), "yayın görseli önbelleğe alınmıyor");
  s.ok();

  s = step("İzolasyon: tedarikçi başka tedarikçinin ürününü açamaz");
  const other = `e2e-v-${run}`;
  sql(
    `INSERT INTO "Vendor"(id,name,"legalName",email,phone,city,"updatedAt") VALUES ('${other}','Diğer','Diğer Ltd','diger-${run}@ornek.de','+900000000','İzmir',now())`,
  );
  sql(
    `INSERT INTO "CatalogProduct"(id,"vendorId",slug,title,"descriptionTr",category,"gpsrManufacturer","createdById","updatedAt") VALUES ('e2e-p-${run}','${other}','e2e-p-${run}','Gizli ürün','Başka tedarikçinin ürünü açıklaması','tekstil','Diğer Ltd','x',now())`,
  );
  const r = await vp.goto(`${BASE}/tedarikci-paneli/urunler/e2e-p-${run}`);
  assert(r.status() === 404, `başka tedarikçinin ürünü açıldı (${r.status()})`);
  s.ok();

  console.log("\nDropship tedarikçi uçtan uca: GEÇTİ");
} catch (e) {
  console.error("\n", e);
  process.exitCode = 1;
} finally {
  await b.close();
}
