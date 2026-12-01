import Link from "next/link";
import { LOST_REASONS } from "@avrupadasat/core/sales";
import { Card, PageHeader, Stat } from "@/components/panel/ui";
import { FUNNEL_PERIODS, salesFunnel } from "@/server/funnel";
import { requireStaff } from "@/server/session";

export const metadata = { title: "Satış hunisi" };

function Rows({
  rows,
  empty,
}: {
  rows: Awaited<ReturnType<typeof salesFunnel>>["report"]["bySource"];
  empty: string;
}) {
  if (!rows.length)
    return (
      <p className="muted" style={{ margin: 0 }}>
        {empty}
      </p>
    );
  return (
    <table className="tbl">
      <thead>
        <tr>
          <th></th>
          <th>Talep</th>
          <th>Rapor</th>
          <th>Teklif</th>
          <th>Kazanılan</th>
          <th>Kaybedilen</th>
          <th>Kazanma %</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <td>{r.key}</td>
            <td>{r.leads}</td>
            <td>{r.reports}</td>
            <td>{r.quotes}</td>
            <td>{r.won}</td>
            <td>{r.lost}</td>
            <td>{r.winRatePct.toLocaleString("tr-TR")}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Yalnız gerçek kayıtlardan hesaplanır; tahmin veya örnek değer gösterilmez */
export default async function SalesFunnelPage({
  searchParams,
}: {
  searchParams: Promise<{ gun?: string }>;
}) {
  await requireStaff("lead.read");
  const { gun } = await searchParams;
  const days = FUNNEL_PERIODS.find((p) => String(p) === gun) ?? 90;
  const { report: f } = await salesFunnel(days);
  const pct = (n: number) => `%${n.toLocaleString("tr-TR")}`;
  return (
    <>
      <p>
        <Link href="/admin/raporlar">← Raporlar</Link>
      </p>
      <PageHeader
        title="Satış hunisi"
        desc={`Son ${days} günde gelen talepler. Kaynak: gclid → Google Ads, fbclid → Meta, yoksa utm_source.`}
      />
      <p className="row" style={{ fontSize: 14 }}>
        {FUNNEL_PERIODS.map((p) => (
          <Link key={p} href={`?gun=${p}`} style={{ fontWeight: p === days ? 800 : 400 }}>
            {p} gün
          </Link>
        ))}
        <a href={`/admin/raporlar/satis/csv?gun=${days}`}>CSV indir</a>
        <Link prefetch={false} href="/admin/raporlar/satis/donusum?tur=won">
          Google Ads dönüşümleri (kazanılan)
        </Link>
        <Link prefetch={false} href="/admin/raporlar/satis/donusum?tur=rapor">
          Google Ads dönüşümleri (rapor)
        </Link>
      </p>
      <div className="stats" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))" }}>
        <Stat label="Talep" value={f.total.leads} hint={`${f.total.won} kazanılan`} />
        <Stat
          label="Talep → rapor"
          value={pct(f.conversion.leadToReport)}
          hint={`${f.total.reports} rapor`}
        />
        <Stat
          label="Rapor → teklif"
          value={pct(f.conversion.reportToQuote)}
          hint={`${f.total.quotes} teklif`}
        />
        <Stat
          label="Teklif → kazanılan"
          value={pct(f.conversion.quoteToWon)}
          hint={
            f.avgDaysToWin === null
              ? "kapanış yok"
              : `ort. ${f.avgDaysToWin.toLocaleString("tr-TR")} günde kapanış`
          }
        />
      </div>
      <Card title="Kanala göre">
        <Rows rows={f.bySource} empty="Bu dönemde talep yok." />
      </Card>
      <div style={{ marginTop: 16 }}>
        <Card title="Kampanyaya göre (utm_campaign)">
          <Rows rows={f.byCampaign} empty="Kampanya etiketli talep yok." />
        </Card>
      </div>
      <div style={{ marginTop: 16 }}>
        <Card title="Reklam sayfası A/B varyantları (/lp/…?v=a|b)">
          <Rows rows={f.byVariant} empty="Varyant bilgisi olan talep yok." />
        </Card>
      </div>
      <div style={{ marginTop: 16 }}>
        <Card title="Kaybedilme nedenleri">
          {f.lostReasons.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              Kaybedilen talep yok.
            </p>
          ) : (
            <dl className="kv">
              {f.lostReasons.map((r) => (
                <div key={r.code} style={{ display: "contents" }}>
                  <dt>{LOST_REASONS[r.code as keyof typeof LOST_REASONS] ?? r.code}</dt>
                  <dd>{r.count}</dd>
                </div>
              ))}
            </dl>
          )}
        </Card>
      </div>
    </>
  );
}
