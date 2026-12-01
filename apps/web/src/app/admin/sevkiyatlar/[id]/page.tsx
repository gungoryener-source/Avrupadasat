import Link from "next/link";
import { fmtDate } from "@/components/AppShell";
import { notFound, redirect } from "next/navigation";
import { shipmentStages } from "@avrupadasat/core/events";
import { can, canAccessTenant } from "@avrupadasat/core/roles";
import { ShipmentDetail } from "@/components/ShipmentDetail";
import { Submit } from "@/components/Submit";
import { db } from "@/server/db";
import { STAGE_LABEL } from "@/server/labels";
import { requireStaff } from "@/server/session";
import { KNOWN_CARRIERS } from "@/server/tracking";
import {
  advanceStageAction,
  arrivedAction,
  receiveAction,
  transportAction,
} from "../../ops-actions";
import { DOC_KIND_LABEL, missingDocs } from "@/server/documents";
import { lotRequired } from "@avrupadasat/core/lots";
import { formatCents } from "@avrupadasat/core/product";

export default async function AdminShipment({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sonuc?: string; hata?: string; uyari?: string }>;
}) {
  const { sonuc, hata, uyari } = await searchParams;
  const s = await requireStaff("shipment.read");
  const { id } = await params;
  const sh = await db().shipment.findUnique({
    where: { id },
    include: {
      tenant: true,
      events: { orderBy: { at: "asc" } },
      lines: { orderBy: { sku: "asc" } },
      documents: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!sh) notFound();
  if (!canAccessTenant(s.actor, sh.tenantId)) redirect("/admin?hata=yetki");
  const write = can(s.actor.role, "shipment.write");
  const locs = new Map(
    (
      await db().stockItem.findMany({
        where: { tenantId: sh.tenantId, sku: { in: sh.lines.map((l) => l.sku) } },
        select: { sku: true, location: true, category: true },
      })
    ).map((i) => [i.sku, i]),
  );
  const missNow = missingDocs(sh.documents.filter((d) => !d.internal).map((d) => d.kind));
  return (
    <>
      <p>
        <Link href="/admin/sevkiyatlar">← Sevkiyatlar</Link>
      </p>
      <h1>
        {sh.tenant.name} · {sh.reference}
      </h1>
      {write && !sh.receivedAt && sh.lines.length > 0 && (
        <div className="row-actions" style={{ margin: "0 0 14px" }}>
          <Link className="btn" href={`/admin/sevkiyatlar/${sh.id}/kabul`}>
            Okutarak mal kabul
          </Link>
          {sh.arrivedAt ? (
            <span className="muted">Depoya varış: {fmtDate(sh.arrivedAt, true)}</span>
          ) : (
            <form action={arrivedAction}>
              <input type="hidden" name="tenantId" value={sh.tenantId} />
              <input type="hidden" name="shipmentId" value={sh.id} />
              <button className="btn btn-o">Depoya ulaştı</button>
            </form>
          )}
        </div>
      )}
      {sonuc === "tasima" && (
        <p className="alert-ok" role="status">
          Taşıma bilgileri kaydedildi.
        </p>
      )}
      {hata && (
        <p className="alert-err" role="alert">
          {hata.slice(0, 200)}
        </p>
      )}
      <ShipmentDetail s={sh} userId={s.userId} />
      {write && !sh.receivedAt && (
        <form action={transportAction} className="card form" style={{ marginTop: 18 }}>
          <h2 style={{ margin: 0, fontSize: 19 }}>Taşıyıcı ve takip</h2>
          <input type="hidden" name="tenantId" value={sh.tenantId} />
          <input type="hidden" name="shipmentId" value={sh.id} />
          <div className="form-row">
            <div className="field">
              <label htmlFor="t-carrier">Taşıyıcı</label>
              <input
                id="t-carrier"
                name="carrier"
                defaultValue={sh.carrier ?? ""}
                list="carriers"
                maxLength={80}
              />
              <datalist id="carriers">
                {KNOWN_CARRIERS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div className="field">
              <label htmlFor="t-no">Takip no</label>
              <input
                id="t-no"
                name="trackingNo"
                defaultValue={sh.trackingNo ?? ""}
                maxLength={40}
              />
            </div>
            <div className="field">
              <label htmlFor="t-eta">Tahmini varış</label>
              <input
                id="t-eta"
                name="expectedAt"
                type="date"
                defaultValue={sh.expectedAt ? sh.expectedAt.toISOString().slice(0, 10) : ""}
              />
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label htmlFor="t-cmr">CMR no</label>
              <input id="t-cmr" name="cmrNo" defaultValue={sh.cmrNo ?? ""} maxLength={40} />
            </div>
            <div className="field">
              <label htmlFor="t-mrn">Gümrük beyannamesi no (MRN)</label>
              <input
                id="t-mrn"
                name="customsRef"
                defaultValue={sh.customsRef ?? ""}
                maxLength={40}
              />
            </div>
            <div className="field">
              <label htmlFor="t-cost">Nakliye maliyeti (€)</label>
              <input
                id="t-cost"
                name="freightCost"
                inputMode="decimal"
                defaultValue={formatCents(sh.freightCostCents)}
                placeholder="0,00"
              />
            </div>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            DHL, DPD, GLS, UPS, Hermes ve FedEx için müşteriye taşıyıcı sitesinde takip bağlantısı
            gösterilir. Durum otomatik çekilmez; aşamaları aşağıdan güncelleyin.
          </p>
          <div>
            <Submit className="btn btn-o">Kaydet</Submit>
          </div>
        </form>
      )}
      {write && !sh.receivedAt && (
        <div className="g2" style={{ marginTop: 18 }}>
          <form action={advanceStageAction} className="card form" id="asama">
            <h2 style={{ margin: 0, fontSize: 19 }}>Aşamayı güncelle</h2>
            {missNow.length > 0 && (
              <div className={uyari === "belge" ? "alert-err" : "alert-warn"} role="alert">
                Eksik belge: {missNow.map((k) => DOC_KIND_LABEL[k]).join(", ")}. Sonraki aşamaya
                geçmek için aşağıdaki kutuyu işaretleyin.
                <label className="chk" style={{ display: "block", marginTop: 6 }}>
                  <input type="checkbox" name="force" /> Eksik belgelere rağmen devam et
                </label>
              </div>
            )}
            <input type="hidden" name="tenantId" value={sh.tenantId} />
            <input type="hidden" name="shipmentId" value={sh.id} />
            <div className="field">
              <label htmlFor="stage">Aşama</label>
              <select
                id="stage"
                name="stage"
                defaultValue={shipmentStages[Math.min(shipmentStages.indexOf(sh.stage) + 1, 3)]}
              >
                {shipmentStages
                  .filter((x) => x !== "DEPO_KABUL")
                  .map((x) => (
                    <option key={x} value={x}>
                      {STAGE_LABEL[x]}
                    </option>
                  ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="note">Not (müşteri görür)</label>
              <input id="note" name="note" maxLength={300} />
            </div>
            <Submit>Kaydet ve müşteriye bildir</Submit>
          </form>
          <form action={receiveAction} className="card form">
            <h2 style={{ margin: 0, fontSize: 19 }}>Mal kabul sayımı</h2>
            <input type="hidden" name="tenantId" value={sh.tenantId} />
            <input type="hidden" name="shipmentId" value={sh.id} />
            <table className="tbl">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Bildirilen</th>
                  <th>Sayılan</th>
                  <th>Hasarlı</th>
                  <th>Raf</th>
                  <th>Parti no</th>
                  <th>SKT</th>
                </tr>
              </thead>
              <tbody>
                {sh.lines.map((l) => (
                  <tr key={l.id}>
                    <td className="mono">{l.sku}</td>
                    <td>{l.quantity}</td>
                    <td>
                      <input
                        name={`r:${l.sku}`}
                        type="number"
                        min={0}
                        defaultValue={l.quantity}
                        style={{ width: 90 }}
                        aria-label={`${l.sku} sayılan`}
                      />
                    </td>
                    <td>
                      <input
                        name={`d:${l.sku}`}
                        type="number"
                        min={0}
                        defaultValue={0}
                        style={{ width: 70 }}
                        aria-label={`${l.sku} hasarlı`}
                      />
                    </td>
                    <td>
                      <input
                        name={`l:${l.sku}`}
                        defaultValue={locs.get(l.sku)?.location ?? ""}
                        placeholder="A-01-02"
                        style={{ width: 110 }}
                        aria-label={`${l.sku} raf`}
                      />
                    </td>
                    <td>
                      <input
                        name={`n:${l.sku}`}
                        defaultValue={l.lotNo ?? ""}
                        maxLength={40}
                        style={{ width: 110 }}
                        aria-label={`${l.sku} parti no`}
                        required={lotRequired(locs.get(l.sku)?.category)}
                      />
                    </td>
                    <td>
                      <input
                        name={`e:${l.sku}`}
                        type="date"
                        defaultValue={l.expiresAt?.toISOString().slice(0, 10) ?? ""}
                        aria-label={`${l.sku} SKT`}
                        required={lotRequired(locs.get(l.sku)?.category)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted" style={{ fontSize: 13, margin: 0 }}>
              Raf ataması zorunlu; gıda ve kozmetikte parti no ve SKT de zorunlu. Okutarak sayım
              için <Link href={`/admin/sevkiyatlar/${sh.id}/kabul`}>okutarak mal kabul</Link>{" "}
              ekranını kullanın.
            </p>
            <Submit>Mal kabulü tamamla (stoğa işle)</Submit>
          </form>
        </div>
      )}
    </>
  );
}
