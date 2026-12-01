/** Müşteri katalog feed'i (Faz 7): yalnız firmanın kendi ürünleri (forTenant) */
import { buildFeed, type FeedOptions } from "@avrupadasat/core/feed";
import { forTenant } from "@avrupadasat/db";
import { db } from "./db";

export async function catalogFeed(tenantId: string, o: FeedOptions) {
  const t = forTenant(db(), tenantId);
  const [items, contents] = await Promise.all([
    t.stockItem.findMany({ orderBy: { sku: "asc" } }),
    t.productContent.findMany(),
  ]);
  const bySku = new Map(contents.map((c) => [c.sku, c]));
  return buildFeed(
    items.map((i) => {
      const c = bySku.get(i.sku);
      return {
        sku: i.sku,
        name: i.name,
        ean: i.ean,
        priceCents: i.priceCents,
        available: Math.max(0, i.quantity - i.reserved),
        titleDe: c?.titleDe ?? null,
        descriptionDe: c?.descriptionDe ?? null,
        bulletsDe: c?.bulletsDe ?? null,
        contentApproved: Boolean(i.contentApprovedAt) || c?.status === "APPROVED",
      };
    }),
    o,
  );
}
