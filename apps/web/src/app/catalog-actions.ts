"use server";
/**
 * Katalog aksiyonları — tedarikçi paneli ve ekip paneli ortak kullanır. Aktör oturumdan
 * belirlenir: ekip rolü yoksa ve onaylı tedarikçi üyesiyse "vendor" (yalnız kendi ürünleri),
 * aksi halde "vendor.manage" izni olan ekip.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { CatalogSaveState } from "@/components/catalog/ProductForm";
import {
  addCatalogImage,
  type CatalogActor,
  generateCatalogContent,
  saveCatalogContent,
  importCatalogCsv,
  removeCatalogImage,
  reviewProduct,
  saveProduct,
  submitProduct,
} from "@/server/catalog";
import { describeFieldErrors, productFromForm } from "@/server/catalog-form";
import { parseCsv } from "@/server/csv";
import { shipDropshipForVendor } from "@/server/dropship";
import { currentSession, requireStaff, requireVendor } from "@/server/session";
import { setShopEnabled } from "@/server/shop";
import { setVendorStatus, updateVendorProfile } from "@/server/vendors";

async function actor(): Promise<CatalogActor & { base: string }> {
  const s = await currentSession();
  if (s && !s.actor && s.vendorId) {
    const v = await requireVendor();
    return {
      kind: "vendor",
      vendorId: v.vendorId,
      userId: v.userId,
      base: "/tedarikci-paneli/urunler",
    };
  }
  const st = await requireStaff("vendor.manage");
  return { kind: "staff", userId: st.actor.userId, base: "/admin/katalog" };
}

const back = (base: string, id: string, msg?: { ok?: string; hata?: string }) => {
  const q = msg?.ok
    ? `?ok=${encodeURIComponent(msg.ok)}`
    : msg?.hata
      ? `?hata=${encodeURIComponent(msg.hata)}`
      : "";
  return `${base}/${id}${q}`;
};

export async function saveProductAction(
  _: CatalogSaveState,
  fd: FormData,
): Promise<CatalogSaveState> {
  const a = await actor();
  const productId = String(fd.get("productId") ?? "") || null;
  const vendorId = a.kind === "vendor" ? a.vendorId : String(fd.get("vendorId") ?? "");
  const r = await saveProduct(a, vendorId, productId, productFromForm(fd));
  if (!r.ok) return { ok: false, error: r.error, problems: describeFieldErrors(r.fieldErrors) };
  if (!productId)
    redirect(
      back(a.base, r.id, { ok: "Ürün taslak olarak kaydedildi. Görsel ekleyip onaya gönderin." }),
    );
  revalidatePath(`${a.base}/${r.id}`);
  return {
    ok: true,
    message:
      r.status === "PENDING"
        ? "Kaydedildi. İçerik değiştiği için ürün yeniden ekip onayına gönderildi."
        : "Kaydedildi.",
  };
}

export async function submitProductAction(fd: FormData) {
  const a = await actor();
  const id = String(fd.get("productId") ?? "");
  const r = await submitProduct(a, id);
  redirect(back(a.base, id, r.ok ? { ok: "Ürün ekip onayına gönderildi." } : { hata: r.error }));
}

export async function uploadCatalogImageAction(fd: FormData) {
  const a = await actor();
  const id = String(fd.get("productId") ?? "");
  const file = fd.get("image");
  if (!(file instanceof File) || file.size === 0)
    redirect(back(a.base, id, { hata: "Görsel seçin" }));
  if (file.size > 3 * 1024 * 1024)
    redirect(back(a.base, id, { hata: "Görsel en çok 3 MB olabilir" }));
  const r = await addCatalogImage(a, id, Buffer.from(await file.arrayBuffer()));
  redirect(back(a.base, id, r.ok ? { ok: "Görsel eklendi." } : { hata: r.error }));
}

export async function removeCatalogImageAction(fd: FormData) {
  const a = await actor();
  const id = String(fd.get("productId") ?? "");
  await removeCatalogImage(a, id, Number(fd.get("index") ?? -1));
  redirect(back(a.base, id, { ok: "Görsel kaldırıldı." }));
}

export type ImportState =
  | { created: number; updated: number; errors: { row: number; message: string }[] }
  | { error: string }
  | undefined;

export async function importCatalogCsvAction(_: ImportState, fd: FormData): Promise<ImportState> {
  const a = await actor();
  const vendorId = a.kind === "vendor" ? a.vendorId : String(fd.get("vendorId") ?? "");
  if (!vendorId) return { error: "Tedarikçi seçin" };
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "CSV dosyası seçin" };
  if (file.size > 2 * 1024 * 1024) return { error: "Dosya en çok 2 MB olabilir" };
  const rows = parseCsv(await file.text());
  if (rows.length > 2001) return { error: "Tek seferde en çok 2000 satır yüklenebilir" };
  return importCatalogCsv(a, vendorId, rows);
}

/* ——— Yalnız ekip ——— */

export async function reviewProductAction(fd: FormData) {
  const s = await requireStaff("vendor.manage");
  const id = String(fd.get("productId") ?? "");
  const decision = String(fd.get("decision") ?? "") as "APPROVE" | "REJECT" | "ARCHIVE";
  if (!["APPROVE", "REJECT", "ARCHIVE"].includes(decision)) redirect(`/admin/katalog/${id}`);
  const r = await reviewProduct(id, decision, String(fd.get("note") ?? "") || null, s.actor.userId);
  redirect(
    back(
      "/admin/katalog",
      id,
      r.ok
        ? { ok: decision === "APPROVE" ? "Ürün yayına alındı." : "Karar kaydedildi." }
        : { hata: r.error },
    ),
  );
}

export async function setVendorStatusAction(fd: FormData) {
  const s = await requireStaff("vendor.manage");
  const id = String(fd.get("vendorId") ?? "");
  const status = String(fd.get("status") ?? "");
  if (!["APPROVED", "SUSPENDED", "REJECTED"].includes(status))
    redirect(`/admin/tedarikciler/${id}`);
  await setVendorStatus(
    id,
    status as "APPROVED" | "SUSPENDED" | "REJECTED",
    String(fd.get("note") ?? "").trim() || null,
    s.actor.userId,
  );
  redirect(`/admin/tedarikciler/${id}?ok=${encodeURIComponent("Durum güncellendi.")}`);
}

export async function generateCatalogContentAction(fd: FormData) {
  const s = await requireStaff("vendor.manage");
  const id = String(fd.get("productId") ?? "");
  const r = await generateCatalogContent(id, s.actor.userId);
  redirect(
    back(
      "/admin/katalog",
      id,
      r.ok ? { ok: "Almanca taslak üretildi; kontrol edip kaydedin." } : { hata: r.error },
    ),
  );
}

export async function saveCatalogContentAction(fd: FormData) {
  const s = await requireStaff("vendor.manage");
  const id = String(fd.get("productId") ?? "");
  const r = await saveCatalogContent(
    id,
    {
      titleDe: String(fd.get("titleDe") ?? ""),
      bulletsDe: String(fd.get("bulletsDe") ?? ""),
      descriptionDe: String(fd.get("descriptionDe") ?? ""),
    },
    s.actor.userId,
  );
  redirect(
    back("/admin/katalog", id, r.ok ? { ok: "Almanca içerik kaydedildi." } : { hata: r.error }),
  );
}

export async function setShopEnabledAction(fd: FormData) {
  const s = await requireStaff("vendor.manage");
  const id = String(fd.get("productId") ?? "");
  const r = await setShopEnabled(id, fd.get("on") === "1", s.actor.userId);
  redirect(`/admin/shop?${r.ok ? "ok=Kaydedildi." : `hata=${encodeURIComponent(r.error)}`}`);
}

/* ——— Yalnız tedarikçi ——— */

export type ShipState = { ok?: boolean; error?: string } | undefined;

export async function shipVendorOrderAction(_: ShipState, fd: FormData): Promise<ShipState> {
  const v = await requireVendor();
  const r = await shipDropshipForVendor(
    v.vendorId,
    v.userId,
    String(fd.get("poId") ?? ""),
    String(fd.get("carrier") ?? ""),
    String(fd.get("trackingNo") ?? ""),
  );
  return r.ok ? { ok: true } : { error: r.error };
}

export async function updateVendorProfileAction(fd: FormData) {
  const v = await requireVendor();
  const opt = (k: string) => String(fd.get(k) ?? "").trim() || undefined;
  const r = await updateVendorProfile(
    v.vendorId,
    {
      phone: String(fd.get("phone") ?? ""),
      website: opt("webAddress"),
      description: opt("description"),
    },
    v.userId,
  );
  redirect(
    `/tedarikci-paneli/firma?${r.ok ? "ok=Kaydedildi." : `hata=${encodeURIComponent(r.error)}`}`,
  );
}
