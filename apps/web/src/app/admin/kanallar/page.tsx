import Link from "next/link";
import { fmtDate } from "@/components/AppShell";
import { tenantScope } from "@/server/admin-data";
import { db } from "@/server/db";
import { CHANNEL_LABEL } from "@/server/labels-ops";
import { requireStaff } from "@/server/session";

export const metadata = { title: "Kanal senkron panosu" };

/** Tüm firmaların pazaryeri bağlantıları: son senkron, hata, bekleme, stok ve takip bildirimi */
export default async function ChannelDashboard() {
  const s = await requireStaff("order.read");
  // Depo iş ortağı (PARTNER) yalnız atandığı firmaları görür
  const scope = tenantScope(s.actor);
  const [conns, tracking] = await Promise.all([
    db().marketplaceConnection.findMany({
      where: scope,
      include: { tenant: { select: { id: true, name: true } } },
      orderBy: [{ failCount: "desc" }, { lastSyncAt: "asc" }],
    }),
    db().order.groupBy({
      by: ["tenantId", "channel"],
      where: { ...scope, trackingPushError: { not: null }, trackingPushedAt: null },
      _count: true,
    }),
  ]);
  const pending = new Map(tracking.map((t) => [`${t.tenantId}:${t.channel}`, t._count]));
  const problems = conns.filter((c) => c.lastError || c.stockPushError).length;
  return (
    <>
      <h1>Kanal senkron panosu</h1>
      <p className="muted">
        {conns.length} bağlantı · {problems} hatalı. Hatalı bağlantılar üstel beklemeyle (15 dk → 24
        sa) yeniden denenir.
      </p>
      <table className="tbl">
        <thead>
          <tr>
            <th>Firma</th>
            <th>Kanal</th>
            <th>Mod</th>
            <th>Son sipariş senkronu</th>
            <th>Son stok gönderimi</th>
            <th>Takip bekleyen</th>
            <th>Hata</th>
          </tr>
        </thead>
        <tbody>
          {conns.map((c) => (
            <tr key={c.id}>
              <td>
                <Link href={`/admin/musteriler/${c.tenant.id}`}>{c.tenant.name}</Link>
              </td>
              <td>{CHANNEL_LABEL[c.channel]}</td>
              <td>
                <span className="tag">{c.mode === "live" ? "Canlı" : "Demo"}</span>
                {c.status !== "ACTIVE" && <span className="tag warn">Durduruldu</span>}
              </td>
              <td>{c.lastSyncAt ? fmtDate(c.lastSyncAt, true) : "—"}</td>
              <td>
                {!c.stockSyncEnabled
                  ? "Kapalı"
                  : c.lastStockPushAt
                    ? fmtDate(c.lastStockPushAt, true)
                    : "—"}
                {c.stockBufferUnits > 0 && (
                  <span className="muted"> · tampon {c.stockBufferUnits}</span>
                )}
              </td>
              <td>{pending.get(`${c.tenantId}:${c.channel}`) ?? 0}</td>
              <td style={{ maxWidth: 320 }}>
                {c.lastError || c.stockPushError ? (
                  <span style={{ color: "var(--err)" }}>
                    {c.lastError ?? c.stockPushError}
                    {c.failCount > 0 && ` (${c.failCount}. hata`}
                    {c.failCount > 0 &&
                      c.nextAttemptAt &&
                      `, sonraki ${fmtDate(c.nextAttemptAt, true)})`}
                    {c.failCount > 0 && !c.nextAttemptAt && ")"}
                  </span>
                ) : (
                  <span className="muted">—</span>
                )}
              </td>
            </tr>
          ))}
          {conns.length === 0 && (
            <tr>
              <td colSpan={7} className="muted">
                Bağlı kanal yok.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}
