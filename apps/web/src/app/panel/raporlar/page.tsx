import Link from "next/link";
import { COST_GROUP } from "@avrupadasat/core/reports";
import { formatEur } from "@avrupadasat/core/pricing";
import { MonthBars } from "@/components/report/Bars";
import { SlaTable } from "@/components/report/SlaTable";
import { Card, PageHeader } from "@/components/panel/ui";
import { costBreakdown, slaReport } from "@/server/reports";
import { requireClient } from "@/server/session";

export const metadata = { title: "Maliyet ve hizmet raporu" };

/** Müşteri: aylık maliyet dökümü (kesilmiş faturalardan) ve deponun servis düzeyi */
export default async function ClientReports() {
  const s = await requireClient("invoice.read");
  const [months, sla] = await Promise.all([
    costBreakdown(s.actor.tenantId),
    slaReport([s.actor.tenantId], 90),
  ]);
  const groups = Object.values(COST_GROUP).filter((g) => months.some((m) => m.groups[g]));
  const total = months.reduce((n, m) => n + m.netCents, 0);
  const eur = (c: number) => formatEur(c, { decimals: true });
  return (
    <>
      <PageHeader
        title="Maliyet ve hizmet raporu"
        desc="Son 12 ay, kesilmiş faturalarınızdan (KDV hariç). İptal edilen faturalar düşülür."
        actions={
          <Link className="btn btn-o btn-sm" href="/panel/raporlar/csv" prefetch={false}>
            CSV indir
          </Link>
        }
      />
      <Card title={`Aylık maliyet (12 ay toplam ${eur(total)})`}>
        <MonthBars
          label="Aylık net maliyet"
          rows={months.map((m) => ({ key: m.period, value: m.netCents }))}
        />
      </Card>
      <div style={{ height: 16 }} />
      <Card title="Kalem dökümü" pad={false}>
        {groups.length === 0 || total === 0 ? (
          <p className="muted" style={{ margin: 16 }}>
            Son 12 ayda faturalanan tutar yok (iptal edilen faturalar düşülür).
          </p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Dönem</th>
                  {groups.map((g) => (
                    <th key={g} className="num">
                      {g}
                    </th>
                  ))}
                  <th className="num">Toplam</th>
                </tr>
              </thead>
              <tbody>
                {months
                  .filter((m) => m.netCents !== 0)
                  .reverse()
                  .map((m) => (
                    <tr key={m.period}>
                      <td className="mono">{m.period}</td>
                      {groups.map((g) => (
                        <td key={g} className="num">
                          {m.groups[g] ? eur(m.groups[g]) : "—"}
                        </td>
                      ))}
                      <td className="num">
                        <b>{eur(m.netCents)}</b>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <div style={{ height: 16 }} />
      <Card title="Depo hizmet düzeyi (son 90 gün, sizin kayıtlarınız)">
        <SlaTable sla={sla} />
        <p className="muted" style={{ fontSize: 12, margin: "8px 0 0" }}>
          Hedefler hizmet sözleşmesindeki değerlerdir. Mal kabul süresi, sevkiyatın depoya ulaştığı
          andan ölçülür; resmî tatiller henüz hesaba katılmaz.
        </p>
      </Card>
    </>
  );
}
