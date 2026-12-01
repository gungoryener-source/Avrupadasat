"use client";
import { useActionState, useState } from "react";
import { Submit } from "@/components/Submit";
import { shipDropshipAction } from "./actions";

export function ShipForm({ token, poId }: { token: string; poId: string }) {
  const [state, action] = useActionState(shipDropshipAction, undefined);
  const [f, setF] = useState({ carrier: "", trackingNo: "" });
  if (state?.ok) return <p className="alert-ok">Gönderim kaydedildi. Teşekkürler!</p>;
  return (
    <form action={action} className="form inline-form">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="poId" value={poId} />
      {state?.error && <p className="alert-err">{state.error}</p>}
      <div className="field">
        <label htmlFor={`c-${poId}`}>Kargo firması</label>
        <input
          id={`c-${poId}`}
          name="carrier"
          required
          maxLength={40}
          value={f.carrier}
          onChange={(e) => setF((p) => ({ ...p, carrier: e.target.value }))}
        />
      </div>
      <div className="field">
        <label htmlFor={`t-${poId}`}>Takip numarası</label>
        <input
          id={`t-${poId}`}
          name="trackingNo"
          required
          maxLength={40}
          value={f.trackingNo}
          onChange={(e) => setF((p) => ({ ...p, trackingNo: e.target.value }))}
        />
      </div>
      <Submit pendingText="Kaydediliyor…">Gönderildi olarak işaretle</Submit>
    </form>
  );
}
