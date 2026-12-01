import { COST_GROUP } from "@avrupadasat/core/reports";
import { audit } from "@/server/audit";
import { toCsv } from "@/server/csv";
import { costBreakdown } from "@/server/reports";
import { requireClient } from "@/server/session";

export const runtime = "nodejs";

const eur = (c: number | undefined) => ((c ?? 0) / 100).toFixed(2).replace(".", ",");

export async function GET() {
  const s = await requireClient("invoice.read");
  const months = await costBreakdown(s.actor.tenantId);
  const groups = Object.values(COST_GROUP);
  await audit({
    actorUserId: s.userId,
    tenantId: s.actor.tenantId,
    action: "data.exported",
    entity: "Invoice",
    meta: { report: "maliyet" },
  });
  const csv = toCsv([
    ["donem", ...groups, "toplam_net_eur"],
    ...months.map((m) => [m.period, ...groups.map((g) => eur(m.groups[g])), eur(m.netCents)]),
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="maliyet-raporu-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
