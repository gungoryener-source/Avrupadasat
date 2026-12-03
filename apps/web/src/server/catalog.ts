/**
 * Dropship kataloğu (D1): ürün ve varyant kaydı, görseller, ekip incelemesi, CSV toplu yükleme.
 * Erişim kuralı: tedarikçi yalnız kendi ürünlerini (vendorId) görür ve değiştirir; ekip hepsini.
 * Onaylı ürünün içeriği tedarikçi tarafından değişirse yeniden onaya düşer; fiyat ve stok
 * değişikliği onay gerektirmez (D2 senkronu bunları satıcılara taşır).
 */
import { randomBytes } from "node:crypto";
import { parseCatalogCsv, productInput, type ProductInput } from "@avrupadasat/core/catalog";
import type { Prisma } from "@avrupadasat/db";
import { audit } from "./audit";
import { db } from "./db";
import { detectType, scanBuffer } from "./files";
import { notifyStaff } from "./notifications";
import { syncCatalogLinks } from "./catalog-seller";
import { slugify } from "./slug";
import { getObject, putObject } from "./storage";

export const MAX_CATALOG_IMAGES = 8;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

export type CatalogActor = { userId: string } & (
  { kind: "vendor"; vendorId: string } | { kind: "staff" }
);

type Img = { key: string; type: string };
export const imagesOf = (p: { images: unknown }): Img[] =>
  Array.isArray(p.images) ? (p.images as Img[]) : [];

async function ownedProduct(actor: CatalogActor, productId: string) {
  const p = await db().catalogProduct.findUnique({
    where: { id: productId },
    include: { variants: { orderBy: { vendorSku: "asc" } }, vendor: true },
  });
  if (!p) return null;
  if (actor.kind === "vendor" && p.vendorId !== actor.vendorId) return null;
  return p;
}

export type SaveResult =
  | { ok: true; id: string; status: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

const CONTENT_FIELDS = [
  "title",
  "descriptionTr",
  "category",
  "brand",
  "hsCode",
  "gpsrManufacturer",
  "gpsrResponsible",
] as const;

/** Ürün oluşturur veya günceller (varyantlar SKU ile eşlenir; listede olmayan varyant silinir) */
export async function saveProduct(
  actor: CatalogActor,
  vendorId: string,
  productId: string | null,
  raw: unknown,
): Promise<SaveResult> {
  if (actor.kind === "vendor" && actor.vendorId !== vendorId)
    return { ok: false, error: "Yetki yok" };
  const parsed = productInput.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[i.path.join(".")] ??= i.message;
    return { ok: false, error: "Alanları kontrol edin", fieldErrors };
  }
  const input: ProductInput = parsed.data;
  const vendor = await db().vendor.findUnique({ where: { id: vendorId } });
  if (!vendor || vendor.status === "REJECTED") return { ok: false, error: "Tedarikçi bulunamadı" };
  const existing = productId ? await ownedProduct(actor, productId) : null;
  if (productId && !existing) return { ok: false, error: "Ürün bulunamadı" };

  // Aynı tedarikçide SKU tekilliği (ürünler arası)
  const clash = await db().catalogVariant.findFirst({
    where: {
      vendorSku: { in: input.variants.map((v) => v.vendorSku), mode: "insensitive" },
      product: { vendorId, ...(existing ? { id: { not: existing.id } } : {}) },
    },
    select: { vendorSku: true },
  });
  if (clash) return { ok: false, error: `SKU başka bir üründe kullanılıyor: ${clash.vendorSku}` };

  let status = existing?.status ?? "DRAFT";
  if (existing && existing.status === "APPROVED" && actor.kind === "vendor") {
    const contentChanged =
      CONTENT_FIELDS.some((f) => (existing[f] ?? null) !== (input[f] ?? null)) ||
      existing.variants.length !== input.variants.length ||
      existing.variants.some((v) => !input.variants.find((n) => n.vendorSku === v.vendorSku));
    if (contentChanged) status = "PENDING";
  }

  const data = {
    title: input.title,
    descriptionTr: input.descriptionTr,
    category: input.category,
    brand: input.brand ?? null,
    hsCode: input.hsCode ?? null,
    gpsrManufacturer: input.gpsrManufacturer,
    gpsrResponsible: input.gpsrResponsible ?? null,
    shipFromTr: input.shipFromTr,
    shipFromDe: input.shipFromDe,
    handlingDays: input.handlingDays,
    status,
    ...(status === "PENDING" && existing?.status !== "PENDING" ? { submittedAt: new Date() } : {}),
  };
  const id = await db().$transaction(async (tx) => {
    const p = existing
      ? await tx.catalogProduct.update({ where: { id: existing.id }, data })
      : await tx.catalogProduct.create({
          data: {
            ...data,
            vendorId,
            slug: `${slugify(input.title).slice(0, 60) || "urun"}-${randomBytes(3).toString("hex")}`,
            createdById: actor.userId,
          },
        });
    // Silinen varyanta bağlı satıcı kartları: stok 0 (bağlantı veritabanında boşaltılır)
    await tx.stockItem.updateMany({
      where: {
        catalogVariant: {
          productId: p.id,
          vendorSku: { notIn: input.variants.map((v) => v.vendorSku) },
        },
      },
      data: { quantity: 0 },
    });
    await tx.catalogVariant.deleteMany({
      where: { productId: p.id, vendorSku: { notIn: input.variants.map((v) => v.vendorSku) } },
    });
    for (const v of input.variants)
      await tx.catalogVariant.upsert({
        where: { productId_vendorSku: { productId: p.id, vendorSku: v.vendorSku } },
        create: { ...v, productId: p.id },
        update: { ...v },
      });
    await audit(
      {
        actorUserId: actor.userId,
        action: existing ? "catalog.updated" : "catalog.created",
        entity: "CatalogProduct",
        entityId: p.id,
        meta: { vendorId, by: actor.kind, status },
      },
      tx,
    );
    // Satıcı mağazalarındaki bağlı kartlar: stok, maliyet, kurallı fiyat
    await syncCatalogLinks({ productIds: [p.id] }, tx);
    return p.id;
  });
  if (status === "PENDING" && existing?.status === "APPROVED")
    await notifyStaff("vendor.manage", {
      type: "task",
      title: `Katalog ürünü yeniden onay bekliyor: ${input.title}`,
      href: `/admin/katalog/${id}`,
    });
  return { ok: true, id, status };
}

/** Tedarikçi ürünü incelemeye gönderir (en az bir görsel şart) */
export async function submitProduct(
  actor: CatalogActor,
  productId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const p = await ownedProduct(actor, productId);
  if (!p) return { ok: false, error: "Ürün bulunamadı" };
  if (!["DRAFT", "REJECTED"].includes(p.status))
    return { ok: false, error: "Ürün zaten incelemede veya yayında" };
  if (imagesOf(p).length === 0) return { ok: false, error: "En az bir görsel yükleyin" };
  if (p.vendor.status !== "APPROVED") return { ok: false, error: "Tedarikçi hesabı onaylı değil" };
  await db().catalogProduct.update({
    where: { id: p.id },
    data: { status: "PENDING", submittedAt: new Date(), reviewNote: null },
  });
  await audit({
    actorUserId: actor.userId,
    action: "catalog.submitted",
    entity: "CatalogProduct",
    entityId: p.id,
  });
  await notifyStaff("vendor.manage", {
    type: "task",
    title: `Katalog ürünü onay bekliyor: ${p.title}`,
    href: `/admin/katalog/${p.id}`,
  });
  return { ok: true };
}

/** Ekip incelemesi: onay (görsel ve onaylı tedarikçi şart) veya düzeltme isteği (not zorunlu) */
export async function reviewProduct(
  productId: string,
  decision: "APPROVE" | "REJECT" | "ARCHIVE",
  note: string | null,
  actorUserId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const p = await ownedProduct({ kind: "staff", userId: actorUserId }, productId);
  if (!p) return { ok: false, error: "Ürün bulunamadı" };
  if (decision === "APPROVE") {
    if (imagesOf(p).length === 0) return { ok: false, error: "Görselsiz ürün onaylanamaz" };
    if (p.vendor.status !== "APPROVED") return { ok: false, error: "Tedarikçi onaylı değil" };
  }
  if (decision === "REJECT" && !note?.trim()) return { ok: false, error: "Düzeltme notu yazın" };
  const status =
    decision === "APPROVE" ? "APPROVED" : decision === "REJECT" ? "REJECTED" : "ARCHIVED";
  await db().catalogProduct.update({
    where: { id: p.id },
    data: {
      status,
      reviewNote: note?.trim().slice(0, 1000) || null,
      ...(status === "APPROVED" ? { approvedAt: new Date(), approvedById: actorUserId } : {}),
      ...(status !== "APPROVED" ? { shopEnabled: false } : {}),
    },
  });
  await syncCatalogLinks({ productIds: [p.id] });
  await audit({
    actorUserId,
    action: "catalog.reviewed",
    entity: "CatalogProduct",
    entityId: p.id,
    meta: { decision },
  });
  return { ok: true };
}

export async function addCatalogImage(
  actor: CatalogActor,
  productId: string,
  data: Buffer,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const p = await ownedProduct(actor, productId);
  if (!p) return { ok: false, error: "Ürün bulunamadı" };
  const imgs = imagesOf(p);
  if (imgs.length >= MAX_CATALOG_IMAGES)
    return { ok: false, error: `En çok ${MAX_CATALOG_IMAGES} görsel` };
  if (!data.length) return { ok: false, error: "Görsel seçin" };
  if (data.length > MAX_IMAGE_BYTES) return { ok: false, error: "Görsel en çok 3 MB olabilir" };
  const type = detectType(data);
  if (!type || !["image/png", "image/jpeg"].includes(type.mime))
    return { ok: false, error: "Yalnız PNG veya JPG" };
  if ((await scanBuffer(data)) === "infected")
    return { ok: false, error: "Dosya güvenlik taramasından geçmedi" };
  const key = await putObject(data);
  await db().catalogProduct.update({
    where: { id: p.id },
    data: { images: [...imgs, { key, type: type.mime }] as Prisma.InputJsonValue },
  });
  return { ok: true };
}

export async function removeCatalogImage(actor: CatalogActor, productId: string, index: number) {
  const p = await ownedProduct(actor, productId);
  if (!p) return;
  const imgs = imagesOf(p).filter((_, i) => i !== index);
  await db().catalogProduct.update({
    where: { id: p.id },
    data: { images: imgs as Prisma.InputJsonValue },
  });
}

/**
 * Görsel okuma. Yayında (onaylı ürün + onaylı tedarikçi) ise herkese açık (vitrin, Shop);
 * değilse yalnız sahibi tedarikçi veya ekip.
 */
export async function readCatalogImage(
  productId: string,
  index: number,
  viewer: { vendorId: string | null; staff: boolean },
) {
  const p = await db().catalogProduct.findUnique({
    where: { id: productId },
    select: { images: true, status: true, vendorId: true, vendor: { select: { status: true } } },
  });
  if (!p) return null;
  const isPublic = p.status === "APPROVED" && p.vendor.status === "APPROVED";
  if (!isPublic && !viewer.staff && viewer.vendorId !== p.vendorId) return null;
  const img = imagesOf(p)[index];
  if (!img) return null;
  return { data: await getObject(img.key), type: img.type, isPublic };
}

/**
 * CSV toplu yükleme: ürün, tedarikçinin mevcut bir SKU'suyla eşleşirse güncellenir, yoksa taslak
 * olarak oluşturulur. Hatalı ürünler satır numarasıyla döner.
 */
export async function importCatalogCsv(actor: CatalogActor, vendorId: string, rows: string[][]) {
  const { products, errors } = parseCatalogCsv(rows);
  let created = 0;
  let updated = 0;
  for (const { key, input } of products) {
    const match = await db().catalogVariant.findFirst({
      where: { vendorSku: { in: input.variants.map((v) => v.vendorSku) }, product: { vendorId } },
      select: { productId: true },
    });
    const r = await saveProduct(actor, vendorId, match?.productId ?? null, input);
    if (!r.ok) errors.push({ row: 0, message: `${key}: ${r.error}` });
    else if (match) updated++;
    else created++;
  }
  await audit({
    actorUserId: actor.userId,
    action: "catalog.imported",
    entity: "Vendor",
    entityId: vendorId,
    meta: { created, updated, errors: errors.length },
  });
  return { created, updated, errors };
}

/** Panel listeleri için ürün + varyant özeti */
export async function vendorProducts(vendorId: string) {
  return db().catalogProduct.findMany({
    where: { vendorId, status: { not: "ARCHIVED" } },
    include: { variants: true },
    orderBy: { updatedAt: "desc" },
  });
}

export { ownedProduct };

/**
 * Katalog düzeyinde Almanca içerik taslağı (AI; anahtar yoksa mock). Ekip düzenleyip kaydeder;
 * satıcı ürünü mağazasına eklediğinde taslak olarak kopyalanır ve satıcı kendi onaylar.
 */
export async function generateCatalogContent(
  productId: string,
  actorUserId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const p = await db().catalogProduct.findUnique({ where: { id: productId } });
  if (!p) return { ok: false, error: "Ürün bulunamadı" };
  const { draftProductContent } = await import("./ai");
  try {
    const d = await draftProductContent({
      title: p.title,
      features: p.descriptionTr,
      category: p.category,
    });
    await db().catalogProduct.update({
      where: { id: p.id },
      data: {
        titleDe: d.titleDe,
        bulletsDe: d.bulletsDe.join("\n"),
        descriptionDe: d.descriptionDe,
      },
    });
    await audit({
      actorUserId,
      action: "catalog.content",
      entity: "CatalogProduct",
      entityId: p.id,
      meta: { generated: true },
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function saveCatalogContent(
  productId: string,
  edits: { titleDe: string; bulletsDe: string; descriptionDe: string },
  actorUserId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const all = `${edits.titleDe}\n${edits.bulletsDe}\n${edits.descriptionDe}`;
  if (all.includes("[Demo]")) return { ok: false, error: "Demo etiketi içeren metni düzenleyin" };
  if (edits.titleDe.trim().length < 5 || edits.descriptionDe.trim().length < 20)
    return { ok: false, error: "Almanca başlık ve açıklama eksik" };
  const u = await db().catalogProduct.updateMany({
    where: { id: productId },
    data: {
      titleDe: edits.titleDe.trim().slice(0, 200),
      bulletsDe: edits.bulletsDe.trim().slice(0, 1500),
      descriptionDe: edits.descriptionDe.trim().slice(0, 2000),
    },
  });
  if (!u.count) return { ok: false, error: "Ürün bulunamadı" };
  await audit({
    actorUserId,
    action: "catalog.content",
    entity: "CatalogProduct",
    entityId: productId,
  });
  return { ok: true };
}
