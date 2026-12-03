"use client";
import { useActionState } from "react";
import { shipVendorOrderAction, type ShipState } from "@/app/catalog-actions";
import { Submit } from "@/components/Submit";

export function VendorShipForm({ id }: { id: string }) {
  const [state, action] = useActionState<ShipState, FormData>(shipVendorOrderAction, undefined);
  if (state?.ok)
    return <p className="alert-ok">Gönderim kaydedildi; takip numarası satıcıya iletildi.</p>;
  return (
    <form action={action} className="inline-form">
      <input type="hidden" name="poId" value={id} />
      {state?.error && <p className="alert-err">{state.error}</p>}
      <div className="field">
        <label htmlFor={`c-${id}`}>Kargo firması</label>
        <input id={`c-${id}`} name="carrier" required minLength={2} maxLength={40} />
      </div>
      <div className="field">
        <label htmlFor={`t-${id}`}>Takip numarası</label>
        <input id={`t-${id}`} name="trackingNo" required pattern="[A-Za-z0-9-]{6,40}" />
      </div>
      <Submit>Gönderildi olarak işaretle</Submit>
    </form>
  );
}
