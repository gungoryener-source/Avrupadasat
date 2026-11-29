"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CHANNEL_KEYS, parsePercentBps } from "@avrupadasat/core/fulfillment";
import { parseEuroToCents } from "@avrupadasat/core/product";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { createManualOrder } from "@/server/orders";
import { requireClient } from "@/server/session";
import type { FormState } from "./portal-actions";

/** Elle / B2B sipariş. Satırlar gizli "lines" alanında "SKU;adet;birim fiyat €" */
export async function manualOrderAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await requireClient("order.create");
  const lines: { sku: string; quantity: number; priceCents: number }[] = [];
  for (const raw of String(fd.get("lines") ?? "").split("\n")) {
    const [sku, q, price] = raw.split(";");
    if (!sku?.trim()) continue;
    const cents = parseEuroToCents(price ?? "");
    const quantity = Number(q);
    if (!Number.isInteger(quantity) || quantity < 1)
      return { error: `${sku}: adet geçersiz`, fieldErrors: { lines: "Adetleri kontrol edin" } };
    if (cents == null && (price ?? "").trim())
      return { error: `${sku}: fiyat geçersiz`, fieldErrors: { lines: "Fiyatları kontrol edin" } };
    lines.push({ sku: sku.trim(), quantity, priceCents: cents ?? 0 });
  }
  const v = (k: string) => String(fd.get(k) ?? "").trim();
  const r = await createManualOrder(
    s.actor.tenantId,
    {
      buyerCompany: v("buyerCompany") || undefined,
      buyerReference: v("buyerReference") || undefined,
      name: v("name"),
      street: v("street"),
      zip: v("zip"),
      city: v("city"),
      country: v("country") || "DE",
      lines,
    },
    s.userId,
  );
  if (!r.ok) return { error: r.reason, fieldErrors: r.fieldErrors };
  revalidatePath("/panel/siparisler");
  redirect(`/panel/siparisler?sonuc=${r.held ? "elle-beklemede" : "elle"}`);
}

/** Kanal komisyon oranları (sipariş kârı hesabı için) */
export async function commissionAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await requireClient("order.create");
  const out: Record<string, number> = {};
  const fieldErrors: Record<string, string> = {};
  for (const k of CHANNEL_KEYS) {
    const raw = String(fd.get(k) ?? "");
    const bps = parsePercentBps(raw);
    if (bps === undefined) fieldErrors[k] = "0–50 arası yüzde (ör. 15 veya 7,5)";
    else out[k] = bps;
  }
  if (Object.keys(fieldErrors).length) return { error: "Oranları kontrol edin", fieldErrors };
  await db().tenant.update({ where: { id: s.actor.tenantId }, data: { commissionBps: out } });
  await audit({
    actorUserId: s.userId,
    tenantId: s.actor.tenantId,
    action: "tenant.updated",
    entity: "Tenant",
    entityId: s.actor.tenantId,
    meta: { commissionBps: out },
  });
  revalidatePath("/panel/siparisler");
  return { ok: "Komisyon oranları kaydedildi" };
}
