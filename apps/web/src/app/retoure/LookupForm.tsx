"use client";
import { useActionState, useState } from "react";
import { FormGuard } from "@/components/FormGuard";
import { lookupAction } from "./actions";

export function LookupForm() {
  const [state, action, pending] = useActionState(lookupAction, undefined);
  // Kontrollü alanlar: hatalı denemeden sonra form sıfırlanınca yazılanlar kaybolmasın
  const [orderNo, setOrderNo] = useState("");
  const [zip, setZip] = useState("");
  return (
    <form action={action} className="form" noValidate>
      <div className="field">
        <label htmlFor="rt-order">Bestellnummer</label>
        <input
          id="rt-order"
          name="orderNo"
          required
          maxLength={64}
          autoComplete="off"
          value={orderNo}
          onChange={(e) => setOrderNo(e.target.value)}
        />
        <small className="muted">
          Steht in Ihrer Bestellbestätigung oder auf dem Lieferschein.
        </small>
      </div>
      <div className="field">
        <label htmlFor="rt-zip">Postleitzahl der Lieferadresse</label>
        <input
          id="rt-zip"
          name="zip"
          required
          maxLength={10}
          autoComplete="postal-code"
          value={zip}
          onChange={(e) => setZip(e.target.value)}
          style={{ maxWidth: 160 }}
        />
      </div>
      <FormGuard resetKey={state} />
      {state?.error && (
        <p className="alert-err" role="alert">
          {state.error}
        </p>
      )}
      <button className="btn btn-p" disabled={pending}>
        {pending ? "Wird gesucht …" : "Bestellung suchen"}
      </button>
    </form>
  );
}
