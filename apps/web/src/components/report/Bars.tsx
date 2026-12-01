import { formatEur } from "@avrupadasat/core/pricing";

/** Basit yatay olmayan sütun grafiği (CSS); değerler cent. Ekran okuyucu için tablo özeti verir. */
export function MonthBars({
  rows,
  label,
}: {
  rows: { key: string; value: number; sub?: number }[];
  label: string;
}) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return (
    <figure className="bars" aria-label={label}>
      <div className="bars-plot" aria-hidden="true">
        {rows.map((r) => (
          <div
            key={r.key}
            className="bars-col"
            title={`${r.key}: ${formatEur(r.value, { decimals: true })}`}
          >
            <div className="bars-bar" style={{ height: `${Math.max(0, (r.value / max) * 100)}%` }}>
              {r.sub != null && r.value > 0 && (
                <div
                  className="bars-sub"
                  style={{ height: `${Math.min(100, (r.sub / r.value) * 100)}%` }}
                />
              )}
            </div>
            <span className="bars-x">{r.key.slice(5)}</span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>{label}</caption>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th>{r.key}</th>
              <td>{formatEur(r.value, { decimals: true })}</td>
              {r.sub != null && <td>{formatEur(r.sub, { decimals: true })}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** Hedefe göre renkli değer: iyi (yeşil) / sınırda (sarı) / kötü (kırmızı) */
export function SlaValue({
  value,
  unit,
  good,
}: {
  value: number | null;
  unit: string;
  good: boolean | null;
}) {
  if (value == null) return <span className="muted">veri yok</span>;
  return (
    <b className={good === null ? "" : good ? "sla-ok" : "sla-bad"}>
      {value.toLocaleString("tr-TR")}
      {unit}
    </b>
  );
}
