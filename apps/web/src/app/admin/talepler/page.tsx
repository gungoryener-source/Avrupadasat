import Link from "next/link";
import type { LeadStatus, Prisma } from "@avrupadasat/db";
import {
  AWAITING_REPORT,
  formatDuration,
  LEAD_STAGE_LABEL,
  leadSource,
  reportSla,
} from "@avrupadasat/core/sales";
import { fmtDate } from "@/components/AppShell";
import { SlaBadge } from "@/components/SlaBadge";
import { nowMs } from "@/server/clock";
import { db } from "@/server/db";
import { requireStaff } from "@/server/session";

export const metadata = { title: "Talepler" };

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ durum?: string; filtre?: string }>;
}) {
  const s = await requireStaff("lead.read");
  const { durum, filtre } = await searchParams;
  const status = durum && durum in LEAD_STAGE_LABEL ? (durum as LeadStatus) : undefined;
  const where: Prisma.LeadWhereInput = {
    ...(status ? { status } : {}),
    ...(filtre === "benim" ? { assigneeId: s.userId } : {}),
    ...(filtre === "geciken"
      ? { status: { in: [...AWAITING_REPORT] }, reportDueAt: { lt: new Date() } }
      : {}),
  };
  const [leads, counts] = await Promise.all([
    db().lead.findMany({ where, orderBy: { createdAt: "desc" }, take: 200 }),
    db().lead.groupBy({ by: ["status"], _count: true }),
  ]);
  const count = new Map(counts.map((c) => [c.status, c._count]));
  const assignees = new Map(
    (
      await db().user.findMany({
        where: {
          id: { in: [...new Set(leads.map((l) => l.assigneeId).filter(Boolean))] as string[] },
        },
        select: { id: true, name: true, email: true },
      })
    ).map((u) => [u.id, u.name ?? u.email]),
  );
  const now = nowMs();
  const link = (q: string, label: string, active: boolean) => (
    <Link href={`/admin/talepler${q}`} style={{ fontWeight: active ? 800 : 400 }}>
      {label}
    </Link>
  );
  return (
    <>
      <h1>Satış hattı</h1>
      <p className="row" style={{ fontSize: 14 }}>
        {link("", "Tümü", !status && !filtre)}
        {link("?filtre=benim", "Bana atananlar", filtre === "benim")}
        {link("?filtre=geciken", "Raporu geciken", filtre === "geciken")}
      </p>
      <p className="row" style={{ fontSize: 14 }}>
        {Object.entries(LEAD_STAGE_LABEL).map(([k, v]) =>
          link(`?durum=${k}`, `${v} (${count.get(k as LeadStatus) ?? 0})`, k === status),
        )}
      </p>
      <table className="tbl">
        <thead>
          <tr>
            <th>Tarih</th>
            <th>Firma</th>
            <th>Kategori</th>
            <th>Kaynak</th>
            <th>Sorumlu</th>
            <th>Durum</th>
            <th>Aşamada</th>
            <th>Rapor</th>
          </tr>
        </thead>
        <tbody>
          {leads.map((l) => {
            const sla = reportSla(l.status, l.reportDueAt, new Date(now));
            return (
              <tr key={l.id}>
                <td>{fmtDate(l.createdAt, true)}</td>
                <td>
                  <Link href={`/admin/talepler/${l.id}`}>{l.companyName}</Link>
                </td>
                <td>{l.category}</td>
                <td>{leadSource(l.attribution as Record<string, string>)}</td>
                <td>
                  {l.assigneeId ? assignees.get(l.assigneeId) : <span className="muted">—</span>}
                </td>
                <td>
                  <span
                    className={`tag ${l.status === "WON" ? "ok" : l.status === "LOST" ? "red" : ""}`}
                  >
                    {LEAD_STAGE_LABEL[l.status]}
                  </span>
                </td>
                <td>{formatDuration(now - l.stageChangedAt.getTime())}</td>
                <td>
                  <SlaBadge state={sla.state} hoursLeft={sla.hoursLeft} />
                </td>
              </tr>
            );
          })}
          {leads.length === 0 && (
            <tr>
              <td colSpan={8} className="muted">
                Kayıt yok.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}
