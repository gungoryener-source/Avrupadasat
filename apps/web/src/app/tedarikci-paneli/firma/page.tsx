import { VENDOR_STATUS_LABEL } from "@avrupadasat/core/catalog";
import { updateVendorProfileAction } from "@/app/catalog-actions";
import { Submit } from "@/components/Submit";
import { db } from "@/server/db";
import { requireVendor } from "@/server/session";

export const metadata = { title: "Firma bilgileri" };

export default async function VendorCompany({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; hata?: string }>;
}) {
  const s = await requireVendor();
  const v = await db().vendor.findUniqueOrThrow({ where: { id: s.vendorId } });
  const q = await searchParams;
  return (
    <>
      <h1>Firma bilgileri</h1>
      {q.ok && <p className="alert-ok">{q.ok.slice(0, 200)}</p>}
      {q.hata && <p className="alert-err">{q.hata.slice(0, 200)}</p>}
      <div className="card">
        <dl className="kv">
          <dt>Firma</dt>
          <dd>{v.name}</dd>
          <dt>Ticaret unvanı</dt>
          <dd>{v.legalName}</dd>
          <dt>Vergi no</dt>
          <dd>{v.taxId ?? "—"}</dd>
          <dt>Şehir</dt>
          <dd>
            {v.city}, {v.country}
          </dd>
          <dt>E-posta</dt>
          <dd>{v.email}</dd>
          <dt>Durum</dt>
          <dd>{VENDOR_STATUS_LABEL[v.status]}</dd>
        </dl>
        <p className="muted">Unvan, vergi no ve e-posta değişikliği için ekibe yazın.</p>
      </div>
      <form action={updateVendorProfileAction} className="card form">
        <div className="field">
          <label htmlFor="f-phone">Telefon</label>
          <input id="f-phone" name="phone" required defaultValue={v.phone} />
        </div>
        <div className="field">
          <label htmlFor="f-web">Web sitesi</label>
          <input id="f-web" name="webAddress" type="url" defaultValue={v.website ?? ""} />
        </div>
        <div className="field">
          <label htmlFor="f-desc">Firma tanıtımı</label>
          <textarea
            id="f-desc"
            name="description"
            rows={4}
            maxLength={2000}
            defaultValue={v.description ?? ""}
          />
        </div>
        <Submit>Kaydet</Submit>
      </form>
    </>
  );
}
