import { formatEur } from "@avrupadasat/core/pricing";
import type { ReconRow } from "@/server/catalog-seller";

/** Aylık mutabakat tablosu (satıcı, tedarikçi ve ekip ekranları ortak) */
export function ReconView({
  title,
  intro,
  ym,
  rows,
  show,
  csvHref,
}: {
  title: string;
  intro: string;
  ym: string;
  rows: ReconRow[];
  show: "vendor" | "seller" | "both";
  csvHref: string;
}) {
  return (
    <>
      <h1>{title}</h1>
      <p className="muted">{intro}</p>
      <form className="inline-form">
        <div className="field">
          <label htmlFor="ay">Ay</label>
          <input id="ay" name="ay" type="month" defaultValue={ym} />
        </div>
        <button className="btn btn-o btn-sm" type="submit">
          Göster
        </button>
        <a className="btn btn-o btn-sm" href={csvHref}>
          CSV indir
        </a>
      </form>
      <table className="tbl">
        <thead>
          <tr>
            {show !== "seller" && <th>Tedarikçi</th>}
            {show !== "vendor" && <th>Satıcı</th>}
            <th>Sipariş</th>
            <th>Adet</th>
            <th>Toptan tutar</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.tenantId}|${r.vendorId}`}>
              {show !== "seller" && <td>{r.vendor}</td>}
              {show !== "vendor" && <td>{r.seller}</td>}
              <td>{r.orders}</td>
              <td>{r.units}</td>
              <td>{formatEur(r.valueCents, { decimals: true })}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={5} className="muted">
                Bu ay kargolanan katalog siparişi yok.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}
