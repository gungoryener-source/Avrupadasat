import { afterAll, describe, expect, it } from "vitest";
import { db } from "./db";
import {
  addCatalogImage,
  importCatalogCsv,
  readCatalogImage,
  reviewProduct,
  saveProduct,
  submitProduct,
} from "./catalog";
import { applyVendor, setVendorStatus } from "./vendors";

const run = `vc${Date.now()}`;
// 1x1 PNG
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const product = (sku: string) => ({
  title: "Pamuklu havlu",
  descriptionTr: "Yüzde yüz pamuk, 600 gsm banyo havlusu.",
  category: "tekstil",
  gpsrManufacturer: "Örnek Tekstil A.Ş., Denizli",
  shipFromTr: true,
  shipFromDe: false,
  handlingDays: 2,
  variants: [{ vendorSku: sku, wholesaleCents: 650, rrpCents: 1990, stock: 10, weightGrams: 600 }],
});
const app = (n: string) => ({
  name: `${run}-${n}`,
  legalName: `${run}-${n} A.Ş.`,
  contactName: "Ali Veli",
  email: `${run}-${n}@ornek.de`,
  phone: "+90 555 000 0000",
  city: "Bursa",
  consentKvkk: true,
  consentTerms: true,
});

describe.skipIf(!process.env.DATABASE_URL)("dropship tedarikçi ve katalog", () => {
  const vendorIds: string[] = [];
  afterAll(async () => {
    await db().catalogProduct.deleteMany({ where: { vendorId: { in: vendorIds } } });
    await db().vendorMember.deleteMany({ where: { vendorId: { in: vendorIds } } });
    await db().vendor.deleteMany({ where: { id: { in: vendorIds } } });
    await db().user.deleteMany({ where: { email: { startsWith: run } } });
  });

  it("başvuru → onay (davet) → ürün → görsel → onaya gönder → yayın; izolasyon", async () => {
    const staff = (
      await db().user.create({ data: { email: `${run}-staff@ornek.de`, name: "Ekip" } })
    ).id;
    const a = await applyVendor(app("a"), `10.0.0.${Date.now() % 200}`);
    const b = await applyVendor(app("b"), `10.1.0.${Date.now() % 200}`);
    if (!a.ok || !b.ok) throw new Error("başvuru");
    vendorIds.push(a.vendorId, b.vendorId);
    // Aynı e-postayla ikinci başvuru alınmaz
    expect(await applyVendor(app("a"), "10.2.0.1")).toEqual({ ok: false, reason: "exists" });

    const ownerA = (await db().vendorMember.findFirstOrThrow({ where: { vendorId: a.vendorId } }))
      .userId;
    const A = { kind: "vendor" as const, vendorId: a.vendorId, userId: ownerA };
    const ownerB = (await db().vendorMember.findFirstOrThrow({ where: { vendorId: b.vendorId } }))
      .userId;
    const B = { kind: "vendor" as const, vendorId: b.vendorId, userId: ownerB };

    // Onaydan önce ürün kaydedilebilir (taslak) ama onaya gönderilemez
    const s1 = await saveProduct(A, a.vendorId, null, product(`${run}-H1`));
    if (!s1.ok) throw new Error(s1.error);
    await addCatalogImage(A, s1.id, PNG);
    expect(await submitProduct(A, s1.id)).toEqual({
      ok: false,
      error: "Tedarikçi hesabı onaylı değil",
    });

    await setVendorStatus(a.vendorId, "APPROVED", null, staff);
    await setVendorStatus(b.vendorId, "APPROVED", null, staff);
    const invite = await db().outboxEvent.findFirst({
      where: { type: "user.invited.v1", payload: { path: ["userId"], equals: ownerA } },
    });
    expect(invite).not.toBeNull();

    // İzolasyon: B, A'nın ürününü göremez, değiştiremez, görsel ekleyemez, gönderemez
    expect((await saveProduct(B, a.vendorId, s1.id, product("X"))).ok).toBe(false);
    expect((await saveProduct(B, b.vendorId, s1.id, product("X"))).ok).toBe(false);
    expect((await addCatalogImage(B, s1.id, PNG)).ok).toBe(false);
    expect((await submitProduct(B, s1.id)).ok).toBe(false);
    expect(await readCatalogImage(s1.id, 0, { vendorId: b.vendorId, staff: false })).toBeNull();
    expect(await readCatalogImage(s1.id, 0, { vendorId: null, staff: false })).toBeNull();
    expect(await readCatalogImage(s1.id, 0, { vendorId: a.vendorId, staff: false })).not.toBeNull();

    // Aynı tedarikçide SKU başka üründe kullanılamaz
    const dup = await saveProduct(A, a.vendorId, null, product(`${run}-H1`));
    expect(dup.ok).toBe(false);

    expect(await submitProduct(A, s1.id)).toEqual({ ok: true });
    expect((await reviewProduct(s1.id, "REJECT", "", staff)).ok).toBe(false); // not şart
    expect(await reviewProduct(s1.id, "APPROVE", null, staff)).toEqual({ ok: true });
    // Yayındaki ürün görseli herkese açık
    const pub = await readCatalogImage(s1.id, 0, { vendorId: null, staff: false });
    expect(pub?.isPublic).toBe(true);

    // Yalnız fiyat/stok değişikliği yayını bozmaz; başlık değişikliği yeniden onaya düşürür
    const priceOnly = product(`${run}-H1`);
    priceOnly.variants[0]!.stock = 3;
    expect(await saveProduct(A, a.vendorId, s1.id, priceOnly)).toMatchObject({
      ok: true,
      status: "APPROVED",
    });
    expect(
      await saveProduct(A, a.vendorId, s1.id, { ...priceOnly, title: "Pamuklu havlu XL" }),
    ).toMatchObject({ ok: true, status: "PENDING" });

    // Askıya alma ürünleri yayından kaldırır
    await reviewProduct(s1.id, "APPROVE", null, staff);
    await setVendorStatus(a.vendorId, "SUSPENDED", "Belge eksik", staff);
    expect((await db().catalogProduct.findUniqueOrThrow({ where: { id: s1.id } })).status).toBe(
      "ARCHIVED",
    );
  });

  it("CSV: yeni ürün taslak, mevcut SKU güncellenir, hatalı ürün raporlanır", async () => {
    const r = await applyVendor(app("c"), `10.3.0.${Date.now() % 200}`);
    if (!r.ok) throw new Error("başvuru");
    vendorIds.push(r.vendorId);
    const userId = (await db().vendorMember.findFirstOrThrow({ where: { vendorId: r.vendorId } }))
      .userId;
    const C = { kind: "vendor" as const, vendorId: r.vendorId, userId };
    const head = [
      "urun_kodu",
      "baslik",
      "kategori",
      "aciklama",
      "uretici_gpsr",
      "sku",
      "toptan_fiyat_eur",
      "satis_fiyati_eur",
      "stok",
      "agirlik_gr",
    ];
    const line = (code: string, sku: string, stock: string, cat = "tekstil") => [
      code,
      "Keten masa örtüsü",
      cat,
      "Doğal keten, 140x200 cm masa örtüsü.",
      "Örnek Tekstil A.Ş.",
      `${run}-${sku}`,
      "8,00",
      "24,90",
      stock,
      "400",
    ];
    const first = await importCatalogCsv(C, r.vendorId, [
      head,
      line("K", "K1", "5"),
      line("Z", "Z1", "1", "yok"),
    ]);
    expect(first).toMatchObject({ created: 1, updated: 0 });
    expect(first.errors).toHaveLength(1);
    const second = await importCatalogCsv(C, r.vendorId, [head, line("K", "K1", "9")]);
    expect(second).toMatchObject({ created: 0, updated: 1, errors: [] });
    const v = await db().catalogVariant.findFirstOrThrow({ where: { vendorSku: `${run}-K1` } });
    expect(v.stock).toBe(9);
  });
});
