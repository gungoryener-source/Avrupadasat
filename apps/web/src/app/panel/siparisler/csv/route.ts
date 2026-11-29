import { forTenant, type OrderStatus, type Prisma, type SalesChannel } from "@avrupadasat/db";
import { audit } from "@/server/audit";
import { toCsv } from "@/server/csv";
import { db } from "@/server/db";
import { orderProfits } from "@/server/fulfillment";
import { CHANNEL_LABEL, ORDER_STATUS } from "@/server/labels-ops";
import { shipTo } from "@/server/orders";
import { requireClient } from "@/server/session";

export const runtime = "nodejs";

const MAX_ROWS = 10_000;
const eur = (c: number | null | undefined) =>
  c == null ? "" : (c / 100).toFixed(2).replace(".", ",");

/** Siparişler CSV (sayfadaki filtrelerle). Alıcı adı yer alır; tam adres yer almaz (veri azaltma). */
export async function GET(req: Request) {
  const s = await requireClient("order.read");
  const u = new URL(req.url).searchParams;
  const durum = u.get("durum");
  const kanal = u.get("kanal");
  const q = u.get("q")?.slice(0, 80);
  const where: Prisma.OrderWhereInput = {
    ...(durum && durum in ORDER_STATUS ? { status: durum as OrderStatus } : {}),
    ...(kanal && kanal in CHANNEL_LABEL ? { channel: kanal as SalesChannel } : {}),
    ...(q
      ? {
          OR: [
            { externalId: { contains: q, mode: "insensitive" } },
            { trackingNo: { contains: q, mode: "insensitive" } },
            { lines: { some: { sku: { contains: q, mode: "insensitive" } } } },
          ],
        }
      : {}),
  };
  const orders = await forTenant(db(), s.actor.tenantId).order.findMany({
    where,
    include: { lines: true },
    orderBy: { orderedAt: "desc" },
    take: MAX_ROWS,
  });
  const profits = await orderProfits(s.actor.tenantId, orders);
  await audit({
    actorUserId: s.userId,
    tenantId: s.actor.tenantId,
    action: "data.exported",
    entity: "Order",
    meta: { rows: orders.length },
  });
  const csv = toCsv([
    [
      "tarih",
      "kanal",
      "siparis_no",
      "durum",
      "alici",
      "ulke",
      "urunler",
      "tutar_eur",
      "komisyon_eur",
      "urun_maliyeti_eur",
      "depo_hizmeti_eur",
      "kargo_eur",
      "net_kar_eur",
      "tasiyici",
      "takip_no",
    ],
    ...orders.map((o) => {
      const p = profits.get(o.id);
      return [
        o.orderedAt.toISOString(),
        CHANNEL_LABEL[o.channel],
        o.externalId,
        ORDER_STATUS[o.status][0],
        o.buyerCompany ?? shipTo(o.shipToEnc).name,
        o.country,
        o.lines.map((l) => `${l.quantity}x ${l.sku}`).join(" "),
        eur(o.itemsCents),
        eur(p?.commissionCents),
        eur(p?.productCostCents),
        eur(p?.fulfillmentCents),
        eur(p?.shippingCents),
        eur(p?.netCents),
        o.carrier ?? "",
        o.trackingNo ?? "",
      ];
    }),
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="siparisler-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
