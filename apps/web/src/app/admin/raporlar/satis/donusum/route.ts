import { audit } from "@/server/audit";
import { googleAdsCsv, offlineConversions, type OfflineKind } from "@/server/offline-conversions";
import { requireStaff } from "@/server/session";

export const runtime = "nodejs";

/** Google Ads → Araçlar → Dönüşümler → Yüklemeler için CSV (gclid'li talepler) */
export async function GET(req: Request) {
  const s = await requireStaff("lead.read");
  const p = new URL(req.url).searchParams;
  const kind: OfflineKind = p.get("tur") === "rapor" ? "report" : "won";
  const days = Math.min(Math.max(Number(p.get("gun")) || 90, 1), 90);
  const { header, rows } = await offlineConversions(kind, days);
  await audit({
    actorUserId: s.userId,
    action: "data.exported",
    entity: "Lead",
    meta: { report: "google-ads-offline", kind, days, rows: rows.length },
  });
  return new Response(googleAdsCsv(header, rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="google-ads-donusum-${kind}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
