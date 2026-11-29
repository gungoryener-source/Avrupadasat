/**
 * Sipariş operasyonu: toplu işlemler, toplama listesi, Lieferschein, kargo etiketi ve sipariş kârı.
 * Taşıyıcı bağlantısı CARRIER_MODE ile seçilir: "mock" (varsayılan; anahtar gerekmez, demo etiketi)
 * veya "live" (DHL/DPD/GLS API'leri — henüz bağlı değil, açık hata verir).
 */
import { randomInt } from "node:crypto";
import {
  chooseCarrier,
  DEFAULT_COMMISSION_BPS,
  isCarrier,
  orderProfit,
  type Carrier,
  type ChannelKey,
  type Profit,
} from "@avrupadasat/core/fulfillment";
import { company, companyAddress } from "@avrupadasat/core/company.config";
import { fefoAllocate } from "@avrupadasat/core/lots";
import { pickPackRate } from "@avrupadasat/core/pricing";
import { can, canAccessTenant, type Actor } from "@avrupadasat/core/roles";
import { db } from "./db";
import {
  deliveryNotesPdf,
  pickListPdf,
  shippingLabelPdf,
  type DeliveryNote,
  type PickRow,
} from "./fulfillment-pdf";
import { CHANNEL_LABEL } from "./labels-ops";
import type { LotRef } from "./lots";
import { packOrder, shipOrder, shipTo } from "./orders";
import { putObject } from "./storage";

export const MAX_BULK = 200;

/* ───────────── Taşıyıcı adaptörü ───────────── */

export interface CarrierAdapter {
  mode: "mock" | "live";
  createLabel(i: {
    carrier: Carrier;
    weightG: number;
    orderNo: string;
    sender: string;
    recipient: ReturnType<typeof shipTo> & { company: string | null };
  }): Promise<{ trackingNo: string; pdf: Uint8Array }>;
}

const TRACK_PREFIX: Record<Carrier, string> = {
  DHL: "00340434",
  DPD: "0150",
  GLS: "GL",
  Hermes: "H10",
};

export const mockCarrier: CarrierAdapter = {
  mode: "mock",
  async createLabel(i) {
    const digits = Array.from({ length: 12 }, () => randomInt(10)).join("");
    const trackingNo = `${TRACK_PREFIX[i.carrier]}${digits}`;
    const pdf = await shippingLabelPdf({ ...i, trackingNo, demo: true });
    return { trackingNo, pdf };
  },
};

export function carrierAdapter(env: NodeJS.ProcessEnv = process.env): CarrierAdapter {
  if ((env.CARRIER_MODE ?? "mock") !== "live") return mockCarrier;
  return {
    mode: "live",
    async createLabel(i) {
      // TODO: DHL Parcel DE Shipping API v2, DPD Shipper Webservice, GLS ShipIT bağlanacak.
      // Anahtarlar: DHL_API_KEY/DHL_USER/DHL_PASSWORD/DHL_BILLING_NUMBER, DPD_DELIS_ID/DPD_PASSWORD,
      // GLS_USER/GLS_PASSWORD/GLS_CONTACT_ID. Sözleşme ve test hesabı gelince yazılacak.
      throw new Error(
        `${i.carrier} canlı etiket bağlantısı henüz kurulmadı (CARRIER_MODE=mock kullanın)`,
      );
    },
  };
}

/* ───────────── Ortak ───────────── */

type BulkResult = { id: string; orderNo: string; ok: boolean; reason?: string };

async function ordersFor(actor: Actor, ids: string[], write: boolean) {
  if (actor.tenantId || !can(actor.role, write ? "order.write" : "order.read")) return [];
  const rows = await db().order.findMany({
    where: { id: { in: ids.slice(0, MAX_BULK) } },
    include: {
      lines: true,
      tenant: { select: { name: true, legalName: true, businessAddress: true } },
    },
    orderBy: { orderedAt: "asc" },
  });
  return rows.filter((o) => canAccessTenant(actor, o.tenantId));
}

/** Depo (gönderici/iade) adresi: WAREHOUSE_ADDRESS, yoksa şirket adresi */
export function warehouseAddress(): string {
  return process.env.WAREHOUSE_ADDRESS?.trim() || companyAddress(company()) || "Lageradresse fehlt";
}

/** Ürün kartlarındaki brüt ağırlıktan sipariş ağırlığı; eksik kart varsa SKU'ları döner */
async function orderWeight(
  tenantId: string,
  lines: { sku: string; quantity: number }[],
): Promise<{ weightG: number } | { missing: string[] }> {
  const items = await db().stockItem.findMany({
    where: { tenantId, sku: { in: lines.map((l) => l.sku) } },
    select: { sku: true, grossWeightG: true },
  });
  const w = new Map(items.map((i) => [i.sku, i.grossWeightG]));
  const missing = lines.filter((l) => !w.get(l.sku)).map((l) => l.sku);
  if (missing.length) return { missing };
  return { weightG: lines.reduce((s, l) => s + (w.get(l.sku) ?? 0) * l.quantity, 0) };
}

/* ───────────── Etiket + kargola ───────────── */

/**
 * Sipariş için taşıyıcı seçer (kural veya elle), etiketi oluşturur ve siparişi kargolar.
 * Ağırlık ürün kartından gelir; eksikse işlem yapılmaz.
 */
export async function labelAndShip(
  actor: Actor,
  orderId: string,
  override?: string,
  adapter: CarrierAdapter = carrierAdapter(),
): Promise<BulkResult> {
  const [o] = await ordersFor(actor, [orderId], true);
  if (!o) return { id: orderId, orderNo: "?", ok: false, reason: "Sipariş bulunamadı" };
  const base = { id: o.id, orderNo: o.externalId };
  if (o.status !== "ALLOCATED" && o.status !== "PACKED")
    return { ...base, ok: false, reason: "Yalnız hazırlanan veya paketlenen sipariş" };
  const w = await orderWeight(o.tenantId, o.lines);
  if ("missing" in w)
    return {
      ...base,
      ok: false,
      reason: `Ürün kartında brüt ağırlık eksik: ${w.missing.join(", ")}`,
    };
  const rule = chooseCarrier(o.country, w.weightG);
  if (!rule.ok && !override) return { ...base, ok: false, reason: rule.reason };
  const carrier: Carrier | null =
    override && isCarrier(override) ? override : rule.ok ? rule.carrier : null;
  if (!carrier) return { ...base, ok: false, reason: "Geçersiz taşıyıcı" };
  const to = shipTo(o.shipToEnc);
  let label: { trackingNo: string; pdf: Uint8Array };
  try {
    label = await adapter.createLabel({
      carrier,
      weightG: w.weightG,
      orderNo: o.externalId,
      sender: `${o.tenant.legalName ?? o.tenant.name} c/o ${warehouseAddress()}`,
      recipient: { ...to, company: o.buyerCompany },
    });
  } catch (e) {
    return { ...base, ok: false, reason: (e as Error).message.slice(0, 200) };
  }
  const labelKey = await putObject(Buffer.from(label.pdf));
  await db().order.update({
    where: { id: o.id },
    data: {
      labelKey,
      weightG: w.weightG,
      shippingCostCents: rule.ok && rule.carrier === carrier ? rule.costCents : null,
    },
  });
  const r = await shipOrder(o.tenantId, o.id, carrier, label.trackingNo, actor.userId);
  return r.ok ? { ...base, ok: true } : { ...base, ok: false, reason: r.reason };
}

export async function bulkLabelAndShip(actor: Actor, ids: string[]): Promise<BulkResult[]> {
  const out: BulkResult[] = [];
  for (const id of ids.slice(0, MAX_BULK)) out.push(await labelAndShip(actor, id));
  return out;
}

export async function bulkPack(actor: Actor, ids: string[]): Promise<BulkResult[]> {
  const orders = await ordersFor(actor, ids, true);
  const out: BulkResult[] = [];
  for (const o of orders) {
    if (o.status !== "ALLOCATED") {
      out.push({ id: o.id, orderNo: o.externalId, ok: false, reason: "Hazırlanan durumda değil" });
      continue;
    }
    const r = await packOrder(o.tenantId, o.id, 1, actor.userId);
    out.push({ id: o.id, orderNo: o.externalId, ok: r.ok, reason: r.ok ? undefined : r.reason });
  }
  return out;
}

/* ───────────── Toplama listesi ───────────── */

/**
 * Seçili siparişlerin toplama listesi: firma + SKU bazında toplanır, partiler FEFO ile önerilir
 * (SKT'si geçmiş parti önerilmez). Liste stok düşmez; düşüm kargolamada yapılır.
 */
export async function pickList(actor: Actor, ids: string[]) {
  const orders = (await ordersFor(actor, ids, false)).filter(
    (o) => o.status === "ALLOCATED" || o.status === "PACKED",
  );
  const need = new Map<string, { tenantId: string; sku: string; qty: number; orders: string[] }>();
  for (const o of orders)
    for (const l of o.lines) {
      const k = `${o.tenantId}|${l.sku}`;
      const e = need.get(k) ?? { tenantId: o.tenantId, sku: l.sku, qty: 0, orders: [] };
      e.qty += l.quantity;
      if (!e.orders.includes(o.externalId)) e.orders.push(o.externalId);
      need.set(k, e);
    }
  const keys = [...need.values()];
  const [items, lots] = keys.length
    ? await Promise.all([
        db().stockItem.findMany({
          where: { OR: keys.map((k) => ({ tenantId: k.tenantId, sku: k.sku })) },
          select: { tenantId: true, sku: true, name: true, location: true },
        }),
        db().stockLot.findMany({
          where: {
            quantity: { gt: 0 },
            OR: keys.map((k) => ({ tenantId: k.tenantId, sku: k.sku })),
          },
        }),
      ])
    : [[], []];
  const rows: PickRow[] = [];
  const warnings: string[] = [];
  for (const k of keys) {
    const item = items.find((i) => i.tenantId === k.tenantId && i.sku === k.sku);
    const mine = lots.filter((l) => l.tenantId === k.tenantId && l.sku === k.sku);
    const { allocations, shortage } = fefoAllocate(mine, k.qty);
    for (const a of allocations)
      rows.push({
        location: a.lot.location ?? item?.location ?? null,
        sku: k.sku,
        name: item?.name ?? k.sku,
        qty: a.qty,
        lotNo: a.lot.lotNo,
        expiresAt: a.lot.expiresAt,
        orders: k.orders,
      });
    if (shortage > 0) {
      const expired = fefoAllocate(mine, k.qty, { includeExpired: true }).shortage < shortage;
      warnings.push(
        `${k.sku}: ${shortage} adet satılabilir partide yok${expired ? " (yalnız SKT'si geçmiş parti var; göndermeyin)" : ""}`,
      );
    }
  }
  rows.sort(
    (a, b) =>
      (a.location ?? "~").localeCompare(b.location ?? "~", "tr") || a.sku.localeCompare(b.sku),
  );
  return { orders: orders.length, rows, warnings };
}

export async function pickListFile(actor: Actor, ids: string[]) {
  const pl = await pickList(actor, ids);
  if (!pl.orders) return null;
  return pickListPdf({
    title: `Toplama listesi · ${pl.orders} sipariş`,
    createdAt: new Date(),
    rows: pl.rows,
    warnings: pl.warnings,
  });
}

/* ───────────── Lieferschein ───────────── */

export async function deliveryNotesFile(actor: Actor, ids: string[]) {
  const orders = await ordersFor(actor, ids, false);
  if (!orders.length) return null;
  const names = await db().stockItem.findMany({
    where: {
      OR: orders.flatMap((o) => o.lines.map((l) => ({ tenantId: o.tenantId, sku: l.sku }))),
    },
    select: { tenantId: true, sku: true, name: true },
  });
  const nameOf = (t: string, s: string) =>
    names.find((n) => n.tenantId === t && n.sku === s)?.name ?? s;
  const ret = warehouseAddress();
  const notes: DeliveryNote[] = orders.map((o) => {
    const to = shipTo(o.shipToEnc);
    return {
      orderNo: o.externalId,
      orderedAt: o.orderedAt,
      channel: CHANNEL_LABEL[o.channel],
      buyerReference: o.buyerReference,
      sender: {
        name: o.tenant.legalName ?? o.tenant.name,
        address: o.tenant.businessAddress ?? ret,
      },
      returnAddress: ret,
      recipient: { ...to, company: o.buyerCompany },
      // Partiler kargolamada belli olur; kargolanmış siparişte gerçek parti yazılır
      lines: o.lines.flatMap((l) => {
        const lots = Array.isArray(l.lots) ? (l.lots as unknown as LotRef[]) : [];
        if (!lots.length)
          return [
            {
              sku: l.sku,
              name: nameOf(o.tenantId, l.sku),
              qty: l.quantity,
              lotNo: null,
              expiresAt: null,
            },
          ];
        return lots.map((r) => ({
          sku: l.sku,
          name: nameOf(o.tenantId, l.sku),
          qty: r.qty,
          lotNo: r.lotNo,
          expiresAt: r.expiresAt ? new Date(r.expiresAt) : null,
        }));
      }),
    };
  });
  return deliveryNotesPdf(notes);
}

/* ───────────── Sipariş kârı ───────────── */

export function commissionRates(raw: unknown): Record<ChannelKey, number> {
  const out = { ...DEFAULT_COMMISSION_BPS } as Record<ChannelKey, number>;
  if (raw && typeof raw === "object")
    for (const k of Object.keys(out) as ChannelKey[]) {
      const v = (raw as Record<string, unknown>)[k];
      if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 5000) out[k] = v;
    }
  return out;
}

/**
 * Sipariş başına net kâr. Hizmet bedeli son 30 günün sipariş sayısına göre pick & pack
 * kademesinden; kargo, etiket oluşturulduysa kayıtlı maliyet, yoksa kural tahmini.
 */
export async function orderProfits(
  tenantId: string,
  orders: {
    id: string;
    channel: ChannelKey;
    country: string;
    itemsCents: number;
    weightG: number | null;
    shippingCostCents: number | null;
    lines: { sku: string; quantity: number }[];
  }[],
): Promise<Map<string, Profit>> {
  const [tenant, items, monthly] = await Promise.all([
    db().tenant.findUnique({ where: { id: tenantId }, select: { commissionBps: true } }),
    db().stockItem.findMany({
      where: {
        tenantId,
        sku: { in: [...new Set(orders.flatMap((o) => o.lines.map((l) => l.sku)))] },
      },
      select: { sku: true, costCents: true, grossWeightG: true },
    }),
    db().order.count({
      where: { tenantId, orderedAt: { gte: new Date(Date.now() - 30 * 86_400_000) } },
    }),
  ]);
  const rates = commissionRates(tenant?.commissionBps);
  const item = new Map(items.map((i) => [i.sku, i]));
  const fee = pickPackRate(monthly);
  const out = new Map<string, Profit>();
  for (const o of orders) {
    const costs = o.lines.map((l) => {
      const c = item.get(l.sku)?.costCents;
      return c ? c * l.quantity : null;
    });
    const productCostCents = costs.some((c) => c == null)
      ? null
      : costs.reduce((s: number, c) => s + c!, 0);
    const weight =
      o.weightG ??
      o.lines.reduce((s, l) => s + (item.get(l.sku)?.grossWeightG ?? 0) * l.quantity, 0);
    const est = chooseCarrier(o.country, weight);
    out.set(
      o.id,
      orderProfit({
        revenueCents: o.itemsCents,
        commissionBps: rates[o.channel],
        productCostCents,
        fulfillmentCents: fee,
        shippingCents: o.shippingCostCents ?? (est.ok ? est.costCents : 0),
      }),
    );
  }
  return out;
}

/* ───────────── Okutarak toplama ───────────── */

export type PickItem = {
  sku: string;
  name: string;
  qty: number;
  codes: string[];
  location: string | null;
  lotHint: string | null;
};

/** Tek siparişin okutarak toplama verisi: satırlar, kabul edilen kodlar, FEFO parti önerisi */
export async function pickState(actor: Actor, orderId: string) {
  const [o] = await ordersFor(actor, [orderId], false);
  if (!o || (o.status !== "ALLOCATED" && o.status !== "PACKED")) return null;
  const pl = await pickList(actor, [o.id]);
  const items = await db().stockItem.findMany({
    where: { tenantId: o.tenantId, sku: { in: o.lines.map((l) => l.sku) } },
    select: { sku: true, name: true, ean: true, labelCode: true, location: true },
  });
  const lines: PickItem[] = o.lines.map((l) => {
    const i = items.find((x) => x.sku === l.sku);
    const rows = pl.rows.filter((r) => r.sku === l.sku);
    return {
      sku: l.sku,
      name: i?.name ?? l.sku,
      qty: l.quantity,
      codes: [i?.labelCode, i?.ean, l.sku]
        .filter((c): c is string => !!c)
        .map((c) => c.toUpperCase()),
      location: rows[0]?.location ?? i?.location ?? null,
      lotHint: rows.length
        ? rows
            .filter((r) => r.lotNo || r.expiresAt)
            .map(
              (r) =>
                `${r.lotNo ?? "partisiz"}${r.expiresAt ? ` (SKT ${r.expiresAt.toISOString().slice(0, 10)})` : ""} ×${r.qty}`,
            )
            .join(", ") || null
        : null,
    };
  });
  lines.sort((a, b) => (a.location ?? "~").localeCompare(b.location ?? "~", "tr"));
  return {
    id: o.id,
    tenantId: o.tenantId,
    orderNo: o.externalId,
    status: o.status,
    tenantName: o.tenant.name,
    warnings: pl.warnings,
    lines,
  };
}
export type PickState = NonNullable<Awaited<ReturnType<typeof pickState>>>;
