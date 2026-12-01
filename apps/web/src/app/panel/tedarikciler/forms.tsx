"use client";
import { useActionState } from "react";
import { Submit } from "@/components/Submit";
import { createSupplierAction, productFulfillmentAction, rotateSupplierAction } from "./actions";

function LinkBox({ link }: { link: string }) {
  return (
    <p className="alert-info">
      Tedarikçi portal bağlantısı (yalnız şimdi gösterilir; tedarikçiye her yeni siparişte
      e-postayla da gider):
      <br />
      <a
        href={link}
        target="_blank"
        rel="noreferrer"
        className="mono"
        style={{ wordBreak: "break-all" }}
      >
        {link}
      </a>
    </p>
  );
}

export function NewSupplierForm() {
  const [state, action] = useActionState(createSupplierAction, undefined);
  return (
    <form action={action} className="form">
      {state?.error && <p className="alert-err">{state.error}</p>}
      {state?.link && <LinkBox link={state.link} />}
      <div className="g2">
        <div className="field">
          <label htmlFor="s-name">Tedarikçi adı</label>
          <input id="s-name" name="name" required minLength={2} maxLength={120} />
        </div>
        <div className="field">
          <label htmlFor="s-email">Sipariş e-postası</label>
          <input id="s-email" name="email" type="email" required />
        </div>
        <div className="field">
          <label htmlFor="s-country">Ülke (ISO kodu)</label>
          <input id="s-country" name="country" defaultValue="TR" maxLength={2} required />
        </div>
        <div className="field">
          <label htmlFor="s-lead">Gönderim süresi (iş günü)</label>
          <input id="s-lead" name="leadTimeDays" type="number" min={1} max={30} defaultValue={3} />
        </div>
      </div>
      <Submit>Tedarikçi ekle</Submit>
    </form>
  );
}

export function RotateLink({ id }: { id: string }) {
  const [state, action] = useActionState(rotateSupplierAction, undefined);
  if (state?.link) return <LinkBox link={state.link} />;
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      {state?.error && <span className="err">{state.error}</span>}
      <Submit>Yeni portal bağlantısı</Submit>
    </form>
  );
}

export function FulfillmentForm({
  id,
  mode,
  supplierId,
  supplierSku,
  suppliers,
}: {
  id: string;
  mode: "WAREHOUSE" | "DROPSHIP";
  supplierId: string | null;
  supplierSku: string | null;
  suppliers: { id: string; name: string }[];
}) {
  const [state, action] = useActionState(productFulfillmentAction, undefined);
  return (
    <form action={action} className="form">
      <input type="hidden" name="id" value={id} />
      {state?.error && <p className="alert-err">{state.error}</p>}
      {state?.ok && <p className="alert-ok">Kaydedildi.</p>}
      <div className="field">
        <label htmlFor="f-mode">Gönderim</label>
        <select id="f-mode" name="mode" defaultValue={mode}>
          <option value="WAREHOUSE">Almanya deposundan</option>
          <option value="DROPSHIP">Tedarikçiden doğrudan alıcıya (dropship)</option>
        </select>
      </div>
      <div className="g2">
        <div className="field">
          <label htmlFor="f-sup">Tedarikçi</label>
          <select id="f-sup" name="supplierId" defaultValue={supplierId ?? ""}>
            <option value="">—</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="f-ssku">Tedarikçi ürün kodu</label>
          <input id="f-ssku" name="supplierSku" maxLength={64} defaultValue={supplierSku ?? ""} />
        </div>
      </div>
      <Submit>Kaydet</Submit>
    </form>
  );
}
