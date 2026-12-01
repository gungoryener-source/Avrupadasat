import { feedTsv, feedXml, validTemplate } from "@avrupadasat/core/feed";
import { audit } from "@/server/audit";
import { catalogFeed } from "@/server/catalog-feed";
import { db } from "@/server/db";
import { requireClient } from "@/server/session";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const s = await requireClient("stock.read");
  const p = new URL(req.url).searchParams;
  const link = p.get("link") ?? "";
  const image = p.get("gorsel") || undefined;
  if (!validTemplate(link) || (image && !validTemplate(image)))
    return new Response("Ürün ve görsel adresi https ile başlamalı ve {sku} içermeli", {
      status: 400,
    });
  const tenant = await db().tenant.findUniqueOrThrow({ where: { id: s.actor.tenantId } });
  const brand = (p.get("marka") || tenant.legalName || tenant.name).slice(0, 70);
  const { items } = await catalogFeed(s.actor.tenantId, {
    brand,
    linkTemplate: link,
    imageTemplate: image,
  });
  const xml = p.get("bicim") === "xml";
  await audit({
    actorUserId: s.userId,
    tenantId: s.actor.tenantId,
    action: "data.exported",
    entity: "StockItem",
    meta: { report: "katalog-feed", format: xml ? "xml" : "tsv", items: items.length },
  });
  const origin = new URL(link.replace("{sku}", "")).origin;
  return new Response(xml ? feedXml(items, { title: brand, link: origin }) : feedTsv(items), {
    headers: {
      "Content-Type": xml
        ? "application/xml; charset=utf-8"
        : "text/tab-separated-values; charset=utf-8",
      "Content-Disposition": `attachment; filename="katalog-feed.${xml ? "xml" : "tsv"}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
