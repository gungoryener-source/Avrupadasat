import { audit } from "@/server/audit";
import { toCsv } from "@/server/csv";
import { FUNNEL_PERIODS, salesFunnel } from "@/server/funnel";
import { requireStaff } from "@/server/session";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const s = await requireStaff("lead.read");
  const gun = new URL(req.url).searchParams.get("gun");
  const days = FUNNEL_PERIODS.find((p) => String(p) === gun) ?? 90;
  const { report: f } = await salesFunnel(days);
  await audit({
    actorUserId: s.userId,
    action: "data.exported",
    entity: "Lead",
    meta: { report: "satis-hunisi", days },
  });
  const head = [
    "grup",
    "anahtar",
    "talep",
    "rapor",
    "teklif",
    "kazanilan",
    "kaybedilen",
    "kazanma_yuzde",
  ];
  const line = (g: string, r: typeof f.total) => [
    g,
    r.key,
    r.leads,
    r.reports,
    r.quotes,
    r.won,
    r.lost,
    String(r.winRatePct).replace(".", ","),
  ];
  const csv = toCsv([
    head,
    line("toplam", f.total),
    ...f.bySource.map((r) => line("kanal", r)),
    ...f.byCampaign.map((r) => line("kampanya", r)),
    ...f.byVariant.map((r) => line("lp_varyant", r)),
    ...f.lostReasons.map((r) => ["kayip_nedeni", r.label, r.count, "", "", "", "", ""]),
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="satis-hunisi-${days}g-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
