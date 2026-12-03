"use server";
import { revalidatePath } from "next/cache";
import { requireVendor } from "@/server/session";
import { parseAsnLines } from "@/server/shipments";
import { ensureVendorWarehouse, vendorAsn } from "@/server/vendor-warehouse";

export type AsnState = { ok?: string; error?: string } | undefined;

export async function openWarehouseAction() {
  const v = await requireVendor();
  await ensureVendorWarehouse(v.vendorId, v.userId);
  revalidatePath("/tedarikci-paneli/almanya-deposu");
}

export async function vendorAsnAction(_: AsnState, fd: FormData): Promise<AsnState> {
  const v = await requireVendor();
  const { lines, errors } = parseAsnLines(String(fd.get("lines") ?? ""));
  if (errors.length) return { error: errors.slice(0, 5).join(" · ") };
  const num = (k: string) => Math.max(0, Number.parseInt(String(fd.get(k) ?? "0"), 10) || 0);
  const exp = String(fd.get("expectedAt") ?? "");
  const r = await vendorAsn(v.vendorId, v.userId, {
    reference: String(fd.get("reference") ?? "").trim(),
    expectedAt: exp ? new Date(`${exp}T12:00:00Z`) : undefined,
    carrier: String(fd.get("carrier") ?? "").trim() || undefined,
    pallets: num("pallets"),
    cartons: num("cartons"),
    lines: lines.map((l) => ({ sku: l.sku, quantity: l.quantity })),
  });
  if (!r.ok) return { error: r.error };
  revalidatePath("/tedarikci-paneli/almanya-deposu");
  return { ok: "Sevkiyat bildirildi. Depo mal kabulü yapınca stok kataloğa otomatik yansır." };
}
