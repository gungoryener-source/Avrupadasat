/**
 * Dropship sipariş bölme (sipariş içe aktarımı tarafından çağrılır). orders.ts'e bağımlılığı
 * yoktur; portal ve gönderim işlemleri dropship.ts'te.
 */
import { DROPSHIP_DEFAULT_LEAD_DAYS, splitOrderLines } from "@avrupadasat/core/dropship";
import type { Prisma } from "@avrupadasat/db";
import { onVendorPurchaseOrder } from "./catalog-seller";
import { emit } from "./outbox";

type Tx = Prisma.TransactionClient;

/** SKU → tedarikçi (yalnız aktif tedarikçiye bağlı dropship ürünler) */
export async function dropshipMap(tx: Tx, tenantId: string): Promise<Map<string, string>> {
  const items = await tx.stockItem.findMany({
    where: { tenantId, fulfillmentMode: "DROPSHIP", supplierId: { not: null } },
    select: { sku: true, supplierId: true },
  });
  if (!items.length) return new Map();
  const active = new Set(
    (
      await tx.supplier.findMany({
        where: { tenantId, active: true, id: { in: items.map((i) => i.supplierId!) } },
        select: { id: true },
      })
    ).map((s) => s.id),
  );
  return new Map(items.filter((i) => active.has(i.supplierId!)).map((i) => [i.sku, i.supplierId!]));
}

/** Siparişin tedarikçilere düşen satırları için PO'lar açar ve tedarikçiye e-posta olayı yazar */
export async function createDropshipOrders<
  L extends { sku: string; quantity: number; priceCents: number },
>(tx: Tx, tenantId: string, orderId: string, bySupplier: Map<string, L[]>, now = new Date()) {
  for (const [supplierId, lines] of bySupplier) {
    const sup = await tx.supplier.findFirstOrThrow({ where: { id: supplierId, tenantId } });
    const items = await tx.stockItem.findMany({
      where: { tenantId, sku: { in: lines.map((l) => l.sku) } },
      select: { sku: true, name: true, supplierSku: true, costCents: true },
    });
    const meta = new Map(items.map((i) => [i.sku, i]));
    // Katalog tedarikçisi satıcının perakende fiyatını görmez: PO toptan fiyatla açılır
    const unit = (l: L) => (sup.vendorId ? (meta.get(l.sku)?.costCents ?? 0) : l.priceCents);
    const po = await tx.dropshipOrder.create({
      data: {
        tenantId,
        orderId,
        supplierId,
        lines: lines.map((l) => ({
          sku: l.sku,
          supplierSku: meta.get(l.sku)?.supplierSku ?? null,
          name: meta.get(l.sku)?.name ?? l.sku,
          quantity: l.quantity,
          priceCents: unit(l),
        })),
        valueCents: lines.reduce((s, l) => s + unit(l) * l.quantity, 0),
        dueBy: new Date(
          now.getTime() + (sup.leadTimeDays || DROPSHIP_DEFAULT_LEAD_DAYS) * 86_400_000,
        ),
      },
    });
    // Katalog tedarikçisi: stok düşer, bağlı kartlar güncellenir, tedarikçi paneline bildirim
    if (sup.vendorId) await onVendorPurchaseOrder(tx, tenantId, sup.vendorId, lines, po.id);
    else if (sup.portalTokenEnc)
      await emit(
        tx,
        "dropship.created.v1",
        {
          dropshipOrderId: po.id,
          supplierEmail: sup.email,
          supplierName: sup.name,
          lines: lines.length,
          dueBy: po.dueBy.toISOString(),
          tokenEnc: sup.portalTokenEnc,
        },
        { tenantId, idempotencyKey: `dropship:${po.id}` },
      );
  }
}

export { splitOrderLines };
