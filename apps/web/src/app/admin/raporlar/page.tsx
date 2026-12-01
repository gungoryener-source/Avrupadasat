import Link from "next/link";
import { can } from "@avrupadasat/core/roles";
import { Card, PageHeader, Stat } from "@/components/panel/ui";
import { nowMs } from "@/server/clock";
import { db } from "@/server/db";
import { CHANNEL_LABEL } from "@/server/labels-ops";
import { requireStaff } from "@/server/session";
import { financeReport, staffSla } from "@/server/reports";
import { MonthBars } from "@/components/report/Bars";
import { SlaTable } from "@/components/report/SlaTable";
import { AGING_BUCKETS, AGING_LABEL } from "@avrupadasat/core/reports";
import { formatEur, packages } from "@avrupadasat/core/pricing";

export const metadata = { title: "Raporlar" };

/** Yalnız veritabanından hesaplanan sayılar; tahmin veya örnek değer gösterilmez */
export default async function Reports() {
  const s = await requireStaff("tenant.read");
  const r = s.actor.role;
  const since = new Date(nowMs() - 30 * 86400_000);
  const [
    tenants,
    orders,
    ordersByChannel,
    ticketsOpened,
    ticketsResolved,
    tasksDone,
    docsReviewed,
    leads,
  ] = await Promise.all([
    db().tenant.groupBy({ by: ["status"], _count: true }),
    db().order.count({ where: { orderedAt: { gte: since } } }),
    db().order.groupBy({
      by: ["channel"],
      _count: true,
      where: { orderedAt: { gte: since } },
    }),
    db().ticket.count({ where: { createdAt: { gte: since } } }),
    db().ticket.count({
      where: { status: { in: ["RESOLVED", "CLOSED"] }, lastActivity: { gte: since } },
    }),
    db().task.count({ where: { completedAt: { gte: since } } }),
    db().document.count({ where: { reviewedAt: { gte: since } } }),
    db().lead.count({ where: { createdAt: { gte: since } } }),
  ]);
  const ts = (k: string) => tenants.find((t) => t.status === k)?._count ?? 0;
  const [sla, fin] = await Promise.all([
    staffSla(s.actor, 90),
    can(r, "invoice.read") ? financeReport(s.actor) : Promise.resolve(null),
  ]);
  const eur = (c: number) => formatEur(c, { decimals: true });
  const links = [
    {
      href: "/admin/raporlar/satis",
      label: "Satış hunisi",
      desc: "Talep → rapor → teklif → kazanılan, kanal ve kampanya kırılımı, kayıp nedenleri",
      perm: "lead.read" as const,
    },
    {
      href: "/admin/partnerler",
      label: "Partner performans karnesi",
      desc: "Depo ve hizmet ortaklarının SLA sonuçları",
      perm: "tenant.read" as const,
    },
    {
      href: "/admin/disa-aktar",
      label: "Muhasebe dışa aktarımı (DATEV)",
      desc: "Kesilmiş faturalar ve satış raporu CSV",
      perm: "data.export" as const,
    },
    {
      href: "/admin/audit",
      label: "Denetim kaydı",
      desc: "Giriş, yetki, dışa aktarma ve kayıt değişiklikleri",
      perm: "audit.read" as const,
    },
  ].filter((l) => can(r, l.perm));
  return (
    <>
      <PageHeader title="Raporlar" desc="Son 30 gün, sistemdeki kayıtlardan hesaplanır." />
      <div className="stats" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))" }}>
        <Stat label="Aktif müşteri" value={ts("ACTIVE")} hint={`${ts("ONBOARDING")} kuruluşta`} />
        <Stat label="Yeni başvuru" value={leads} hint="30 gün" />
        <Stat label="Sipariş" value={orders} hint="30 gün, tüm kanallar" />
        <Stat label="Çözülen destek" value={ticketsResolved} hint={`${ticketsOpened} yeni talep`} />
      </div>
      <div className="grid grid-2">
        <Card title="Kanallara göre sipariş (30 gün)">
          {ordersByChannel.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              Bu dönemde sipariş yok.
            </p>
          ) : (
            <dl className="kv">
              {ordersByChannel.map((c) => (
                <div key={c.channel} style={{ display: "contents" }}>
                  <dt>{CHANNEL_LABEL[c.channel]}</dt>
                  <dd>{c._count}</dd>
                </div>
              ))}
            </dl>
          )}
        </Card>
        <Card title="Ekip çıktısı (30 gün)">
          <dl className="kv">
            <dt>Tamamlanan görev</dt>
            <dd>{tasksDone}</dd>
            <dt>İncelenen belge</dt>
            <dd>{docsReviewed}</dd>
            <dt>Çözülen/kapanan talep</dt>
            <dd>{ticketsResolved}</dd>
          </dl>
        </Card>
      </div>
      <div style={{ marginTop: 16 }}>
        <Card title="Servis düzeyi (son 90 gün, tüm müşteriler)">
          <SlaTable sla={sla} />
        </Card>
      </div>
      {fin && (
        <>
          <div
            className="stats"
            style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))", marginTop: 16 }}
          >
            <Stat
              label="MRR (aylık sabit ücret)"
              value={eur(fin.mrrCents)}
              hint="kullanım bedelleri hariç"
            />
            <Stat
              label="Açık alacak"
              value={eur(fin.openCents)}
              hint={`${AGING_BUCKETS.reduce((n, b) => n + fin.aging[b].count, 0)} fatura`}
            />
            <Stat
              label="Vadesi geçen"
              value={eur(fin.openCents - fin.aging.not_due.grossCents)}
              hint="1 gün ve üzeri"
            />
          </div>
          <div className="grid grid-2">
            <Card title="Faturalanan (brüt) ve tahsil edilen, 12 ay">
              <MonthBars
                label="Aylık faturalanan ve tahsil edilen"
                rows={fin.months.map((m) => ({
                  key: m.period,
                  value: m.grossCents,
                  sub: m.paidCents,
                }))}
              />
              <p className="muted" style={{ fontSize: 12, margin: "6px 0 0" }}>
                Koyu: kesilen (iptaller düşülmüş); açık ton: aynı aydan tahsil edilen.
              </p>
            </Card>
            <Card title="Açık alacak yaşlandırma">
              <dl className="kv">
                {AGING_BUCKETS.map((b) => (
                  <div key={b} style={{ display: "contents" }}>
                    <dt>{AGING_LABEL[b]}</dt>
                    <dd>
                      {eur(fin.aging[b].grossCents)}{" "}
                      <span className="muted">({fin.aging[b].count})</span>
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="muted" style={{ fontSize: 12, margin: "8px 0 0" }}>
                Paketler:{" "}
                {Object.entries(fin.packages)
                  .map(
                    ([k, n]) =>
                      `${k === "NONE" ? "paketsiz" : packages[k as keyof typeof packages].name} ${n}`,
                  )
                  .join(" · ")}
              </p>
            </Card>
          </div>
          <div style={{ marginTop: 16 }}>
            <Card title="Müşteri başına gelir (12 ay, net)" pad={false}>
              {fin.tenants.length === 0 ? (
                <p className="muted" style={{ margin: 16 }}>
                  Bu dönemde kesilmiş fatura yok.
                </p>
              ) : (
                <table className="tbl tbl-stack">
                  <thead>
                    <tr>
                      <th>Firma</th>
                      <th className="num">Net gelir</th>
                      <th className="num">İçindeki yansıtılan masraf</th>
                      <th className="num">Hizmet geliri</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fin.tenants.slice(0, 25).map((t) => (
                      <tr key={t.tenantId}>
                        <td>
                          <Link href={`/admin/musteriler/${t.tenantId}?sekme=fatura`}>
                            {t.name}
                          </Link>
                        </td>
                        <td data-l="Net gelir" className="num">
                          {eur(t.netCents)}
                        </td>
                        <td data-l="Yansıtılan masraf" className="num">
                          {eur(t.disbCents)}
                        </td>
                        <td data-l="Hizmet geliri" className="num">
                          <b>{eur(t.netCents - t.disbCents)}</b>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </div>
        </>
      )}
      {links.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <Card title="Ayrıntılı raporlar">
            <ul className="ls">
              {links.map((l) => (
                <li key={l.href}>
                  <div className="ls-main">
                    <Link href={l.href}>{l.label}</Link>
                    <small>{l.desc}</small>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </>
  );
}
