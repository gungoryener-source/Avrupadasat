import Link from "next/link";
import { can } from "@avrupadasat/core/roles";
import { fmtDate } from "@/components/AppShell";
import { Badge, Card, EmptyState, PageHeader } from "@/components/panel/ui";
import { Submit } from "@/components/Submit";
import { tenantOptions } from "@/server/admin-data";
import { requireStaff } from "@/server/session";
import { listStocktakes } from "@/server/stocktake";
import { openStocktakeAction } from "../../stocktake-actions";

export const metadata = { title: "Envanter sayımı" };

const STATUS: Record<string, [string, "blue" | "green" | "neutral"]> = {
  OPEN: ["Sürüyor", "blue"],
  DONE: ["Tamamlandı", "green"],
  CANCELED: ["İptal", "neutral"],
};

export default async function StocktakeList({
  searchParams,
}: {
  searchParams: Promise<{ hata?: string }>;
}) {
  const s = await requireStaff("stock.read");
  const { hata } = await searchParams;
  const write = can(s.actor.role, "stock.write");
  const [rows, tenants] = await Promise.all([listStocktakes(s.actor), tenantOptions(s.actor)]);
  return (
    <>
      <PageHeader
        title="Envanter sayımı"
        crumbs={[{ href: "/admin/stok", label: "Depo ve stok" }]}
        desc="Sayım açılınca o anki stok (parti ve raf bazında) beklenen olarak alınır. Okutarak veya elle sayılır; tamamlanınca farklar stoğa işlenir."
      />
      {hata && (
        <p className="alert-err" role="alert">
          {hata.slice(0, 200)}
        </p>
      )}
      <div className="grid grid-main">
        <div>
          {rows.length === 0 ? (
            <Card>
              <EmptyState title="Sayım yok" text="İlk sayımı sağdan başlatın." />
            </Card>
          ) : (
            <div className="tw">
              <table className="tbl tbl-stack">
                <thead>
                  <tr>
                    <th>Açılış</th>
                    <th>Firma</th>
                    <th>Kapsam</th>
                    <th>Durum</th>
                    <th className="num">Sayılan</th>
                    <th className="num">Fark</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <Link href={`/admin/stok/sayim/${r.id}`}>{fmtDate(r.createdAt, true)}</Link>
                      </td>
                      <td data-l="Firma">{r.tenantName}</td>
                      <td data-l="Kapsam" className="mono">
                        {r.scope ? `${r.scope}…` : "Tüm stok"}
                      </td>
                      <td data-l="Durum">
                        <Badge tone={STATUS[r.status]![1]}>{STATUS[r.status]![0]}</Badge>
                      </td>
                      <td data-l="Sayılan" className="num">
                        {r.counted} / {r.lines}
                      </td>
                      <td data-l="Fark" className="num">
                        {r.diffs}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {write && (
          <form action={openStocktakeAction} className="card form" style={{ alignSelf: "start" }}>
            <h2 style={{ margin: 0, fontSize: 17 }}>Yeni sayım</h2>
            <div className="field">
              <label htmlFor="st-tenant">Firma</label>
              <select id="st-tenant" name="tenantId" required defaultValue="">
                <option value="" disabled>
                  Firma seçin
                </option>
                {tenants.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="st-scope">Raf öneki (isteğe bağlı)</label>
              <input id="st-scope" name="scope" maxLength={24} placeholder="ör. A-01" />
              <small className="muted">Boş bırakılırsa firmanın tüm stoğu sayılır.</small>
            </div>
            <div className="field">
              <label htmlFor="st-note">Not</label>
              <input id="st-note" name="note" maxLength={200} placeholder="ör. yıl sonu sayımı" />
            </div>
            <Submit>Sayımı başlat</Submit>
          </form>
        )}
      </div>
    </>
  );
}
