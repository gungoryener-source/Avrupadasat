import type { AsnLine, Document, Shipment, ShipmentEvent } from "@avrupadasat/db";
import { shipmentProgress, stageName } from "@avrupadasat/core/shipment-stages";
import { formatCents } from "@avrupadasat/core/product";
import { fmtDate } from "@/components/AppShell";
import { DOC_KIND_LABEL, missingDocs } from "@/server/documents";
import { signDownload } from "@/server/files";
import { trackingUrl } from "@/server/tracking";

type Full = Shipment & { events: ShipmentEvent[]; lines: AsnLine[]; documents: Document[] };

/** Müşteri ve ekip panelinde ortak sevkiyat görünümü */
export function ShipmentDetail({
  s,
  userId,
  uploadHref,
}: {
  s: Full;
  userId: string;
  /** Müşteri panelinde: eksik belge türü için yükleme bağlantısı */
  uploadHref?: (kind: string) => string;
}) {
  const steps = shipmentProgress(s.stage, !!s.receivedAt);
  const miss = missingDocs(s.documents.map((d) => d.kind));
  return (
    <div className="g2">
      <div className="card">
        <h2 style={{ marginTop: 0, fontSize: 19 }}>Takip</h2>
        <ol className="timeline">
          {steps.map((st) => {
            const ev =
              st.key === "STOK" ? null : [...s.events].reverse().find((e) => e.stage === st.key);
            const when = st.key === "STOK" ? s.receivedAt : ev?.at;
            return (
              <li
                key={st.key}
                className={st.done ? "done" : st.current ? "current" : ""}
                aria-current={st.current ? "step" : undefined}
              >
                <b>{stageName(st.key)}</b>
                <span className="muted" style={{ fontSize: 13 }}>
                  {when
                    ? `${fmtDate(when, true)}${ev?.note ? ` · ${ev.note}` : ""}${st.current ? " · şu an" : ""}`
                    : st.current
                      ? "Şu an"
                      : st.done
                        ? "—"
                        : "Bekleniyor"}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="muted" style={{ fontSize: 13 }}>
          {s.pallets} palet · {s.cartons} koli {s.origin && `· ${s.origin}`}{" "}
          {s.carrier && `· ${s.carrier}`}{" "}
          {s.expectedAt && `· tahmini varış ${fmtDate(s.expectedAt)}`}
        </p>
        {(s.cmrNo || s.customsRef || s.freightCostCents != null) && (
          <p className="muted" style={{ fontSize: 13 }}>
            {s.cmrNo && (
              <>
                CMR <span className="mono">{s.cmrNo}</span>{" "}
              </>
            )}
            {s.customsRef && (
              <>
                · Beyanname <span className="mono">{s.customsRef}</span>{" "}
              </>
            )}
            {s.freightCostCents != null && <>· Nakliye {formatCents(s.freightCostCents)} €</>}
          </p>
        )}
        {s.trackingNo && (
          <p style={{ fontSize: 13.5, marginBottom: 0 }}>
            Takip no <span className="mono">{s.trackingNo}</span>
            {trackingUrl(s.carrier, s.trackingNo) && (
              <>
                {" · "}
                <a
                  href={trackingUrl(s.carrier, s.trackingNo)!}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Taşıyıcı sitesinde takip et ↗
                </a>
              </>
            )}
          </p>
        )}
      </div>
      <div className="card" id="belgeler" style={{ scrollMarginTop: 80 }}>
        <h2 style={{ marginTop: 0, fontSize: 19 }}>Belgeler</h2>
        {miss.length > 0 && (
          <div className="alert-err">
            <b>Eksik belgeler</b>
            <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
              {miss.map((k) => (
                <li key={k}>
                  {DOC_KIND_LABEL[k]}
                  {uploadHref && (
                    <>
                      {" · "}
                      <a href={uploadHref(k)}>Yükle</a>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        <table className="tbl">
          <tbody>
            {s.documents.map((d) => (
              <tr key={d.id}>
                <td>{DOC_KIND_LABEL[d.kind]}</td>
                <td>
                  <a href={signDownload(d.id, userId)}>{d.filename}</a>
                </td>
                <td className="muted" style={{ fontSize: 12 }}>
                  {Math.ceil(d.size / 1024)} KB · {fmtDate(d.createdAt)}
                </td>
              </tr>
            ))}
            {s.documents.length === 0 && (
              <tr>
                <td className="muted">Belge yok.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="card" style={{ gridColumn: "1 / -1" }}>
        <h2 style={{ marginTop: 0, fontSize: 19 }}>Ürünler</h2>
        <table className="tbl">
          <thead>
            <tr>
              <th>SKU</th>
              <th>Bildirilen</th>
              <th>Sayılan</th>
              <th>Hasarlı</th>
              <th>Fark</th>
            </tr>
          </thead>
          <tbody>
            {s.lines.map((l) => {
              const diff = l.receivedQty === null ? null : l.receivedQty - l.quantity;
              return (
                <tr key={l.id}>
                  <td className="mono">{l.sku}</td>
                  <td>{l.quantity}</td>
                  <td>{l.receivedQty ?? "—"}</td>
                  <td>{l.damagedQty || "—"}</td>
                  <td>
                    {diff === null ? (
                      "—"
                    ) : (
                      <span className={`tag ${diff === 0 ? "ok" : "red"}`}>
                        {diff > 0 ? `+${diff}` : diff}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
