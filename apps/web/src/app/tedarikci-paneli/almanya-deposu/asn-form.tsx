"use client";
import { startTransition, useActionState } from "react";
import { type AsnState, vendorAsnAction } from "./actions";

export function VendorAsnForm({ skus }: { skus: string[] }) {
  const [state, action, pending] = useActionState<AsnState, FormData>(vendorAsnAction, undefined);
  return (
    <form
      className="form"
      id="depo-sevkiyat"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      {state?.ok && (
        <p className="alert-ok" role="status">
          {state.ok}
        </p>
      )}
      {state?.error && <p className="alert-err">{state.error}</p>}
      <div className="g3">
        <div className="field">
          <label htmlFor="a-ref">Sevkiyat referansı</label>
          <input id="a-ref" name="reference" required minLength={2} maxLength={60} />
        </div>
        <div className="field">
          <label htmlFor="a-exp">Tahmini varış</label>
          <input id="a-exp" name="expectedAt" type="date" />
        </div>
        <div className="field">
          <label htmlFor="a-car">Nakliyeci</label>
          <input id="a-car" name="carrier" maxLength={80} />
        </div>
        <div className="field">
          <label htmlFor="a-pal">Palet</label>
          <input id="a-pal" name="pallets" type="number" min={0} defaultValue={0} />
        </div>
        <div className="field">
          <label htmlFor="a-car2">Koli</label>
          <input id="a-car2" name="cartons" type="number" min={0} defaultValue={1} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="a-lines">Ürünler (her satıra: SKU;adet)</label>
        <textarea
          id="a-lines"
          name="lines"
          rows={5}
          required
          placeholder={skus
            .slice(0, 3)
            .map((s) => `${s};10`)
            .join("\n")}
        />
      </div>
      <button type="submit" className="btn" disabled={pending} aria-busy={pending}>
        {pending ? "Gönderiliyor…" : "Sevkiyatı bildir"}
      </button>
    </form>
  );
}
