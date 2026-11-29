/** Ortak stok görünümleri: ürün küçük görseli ve hareket tablosu (müşteri + ekip) */
import { fmtDate } from "@/components/AppShell";
import { Badge, EmptyState, Pager } from "@/components/panel/ui";
import { EXPIRY_LABEL, expiryStatus, formatExpiry } from "@avrupadasat/core/lots";
import { MOVEMENT_LABEL, type LotView, type listMovements } from "@/server/stock";

export function Thumb({ id, has, name }: { id: string; has: boolean; name: string }) {
  return has ? (
    // eslint-disable-next-line @next/next/no-img-element -- yetkili rota, optimize edilmez
    <img className="thumb" src={`/api/urun-gorsel/${id}`} alt={name} width={40} height={40} />
  ) : (
    <span className="thumb thumb-empty" aria-hidden="true" />
  );
}

export function MovementTable({
  data,
  params,
  showSku = true,
}: {
  data: Awaited<ReturnType<typeof listMovements>>;
  params: Record<string, string | undefined>;
  showSku?: boolean;
}) {
  if (data.total === 0)
    return (
      <div className="pc">
        <EmptyState
          title="Hareket yok"
          text="Mal kabul, sipariş çıkışı, iade ve sayım düzeltmeleri burada listelenir."
        />
      </div>
    );
  return (
    <>
      <div className="tw">
        <table className="tbl tbl-stack">
          <thead>
            <tr>
              <th>Zaman</th>
              {showSku && <th>SKU</th>}
              <th>Hareket</th>
              <th className="num">Miktar</th>
              <th>Açıklama</th>
              <th>Kişi</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((m) => (
              <tr key={m.id}>
                <td style={{ whiteSpace: "nowrap" }}>{fmtDate(m.createdAt, true)}</td>
                {showSku && (
                  <td data-l="SKU" className="mono">
                    {m.sku}
                  </td>
                )}
                <td data-l="Hareket">
                  <Badge
                    tone={
                      m.reason === "RECEIVE" || m.reason === "RETURN"
                        ? "green"
                        : m.reason === "ORDER"
                          ? "blue"
                          : m.reason === "DAMAGE"
                            ? "red"
                            : "neutral"
                    }
                  >
                    {MOVEMENT_LABEL[m.reason] ?? m.reason}
                  </Badge>
                </td>
                <td data-l="Miktar" className="num mono">
                  {m.delta > 0 ? `+${m.delta}` : m.delta}
                </td>
                <td data-l="Açıklama" className="muted" style={{ fontSize: 13 }}>
                  {m.lotNo && !m.note?.includes(m.lotNo) && (
                    <>
                      Parti <span className="mono">{m.lotNo}</span>
                      {m.note ? " · " : ""}
                    </>
                  )}
                  {m.note ?? (m.lotNo ? "" : "—")}
                </td>
                <td data-l="Kişi" style={{ fontSize: 13 }}>
                  {m.actorUserId ? (data.who[m.actorUserId] ?? "—") : "Sistem"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={data.page} pageSize={data.pageSize} total={data.total} params={params} />
    </>
  );
}

/** SKT rozeti: geçmiş (kırmızı) / yaklaşıyor (sarı) / normal (yalnız tarih) */
export function ExpiryBadge({ date }: { date: Date | null }) {
  if (!date) return <span className="muted">—</span>;
  const st = expiryStatus(date);
  return (
    <span style={{ whiteSpace: "nowrap" }}>
      <span className="mono">{formatExpiry(date)}</span>{" "}
      {st === "expired" && <Badge tone="red">{EXPIRY_LABEL.expired}</Badge>}
      {st === "soon" && <Badge tone="amber">{EXPIRY_LABEL.soon}</Badge>}
    </span>
  );
}

/** Liste hücresi: parti sayısı ve en yakın SKT (FEFO ile ilk çıkacak parti) */
export function LotSummary({ lots }: { lots: LotView[] }) {
  const dated = lots.filter((l) => l.expiresAt);
  const named = lots.filter((l) => l.lotNo);
  if (!dated.length && !named.length) return <span className="muted">—</span>;
  return (
    <span style={{ fontSize: 13 }}>
      {lots.length} parti
      {dated[0] && (
        <>
          <br />
          <ExpiryBadge date={dated[0].expiresAt} />
        </>
      )}
    </span>
  );
}

/** Ürünün partileri (FEFO sırası: üstteki önce çıkar) */
export function LotTable({ lots }: { lots: LotView[] }) {
  if (!lots.length)
    return (
      <p className="muted" style={{ margin: 0 }}>
        Depoda bu ürün yok.
      </p>
    );
  return (
    <div className="tw" style={{ border: 0 }}>
      <table className="tbl tbl-stack">
        <thead>
          <tr>
            <th>Parti no</th>
            <th>SKT</th>
            <th>Raf</th>
            <th className="num">Adet</th>
          </tr>
        </thead>
        <tbody>
          {lots.map((l) => (
            <tr key={l.id}>
              <td data-l="Parti no" className="mono">
                {l.lotNo ?? <span className="muted">partisiz</span>}
              </td>
              <td data-l="SKT">
                <ExpiryBadge date={l.expiresAt} />
              </td>
              <td data-l="Raf" className="mono">
                {l.location ?? "—"}
              </td>
              <td data-l="Adet" className="num">
                {l.quantity}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
