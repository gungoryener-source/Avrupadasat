"use client";
import { useRef, useState } from "react";
import { formatBps, type ChannelKey } from "@avrupadasat/core/fulfillment";
import { commissionAction, manualOrderAction } from "@/app/panel/order-actions";
import { Submit } from "@/components/Submit";
import { ActionForm, FieldError } from "./ActionForm";

type Row = { key: number; sku: string; qty: string; price: string };
const empty = (key: number): Row => ({ key, sku: "", qty: "1", price: "" });

/**
 * Elle / B2B sipariş: alıcı (firma), teslimat adresi ve ürün satırları.
 * Stok pazaryeri siparişleriyle aynı yoldan ayrılır; yetmezse sipariş "Beklemede" açılır.
 */
export function ManualOrderForm({
  products,
}: {
  products: {
    sku: string;
    name: string;
    available: number;
    priceCents: number | null;
    /** Tedarikçiden doğrudan gönderilir (depo stoğu kullanılmaz) */
    dropship?: boolean;
  }[];
}) {
  const [rows, setRows] = useState<Row[]>([empty(1)]);
  const seq = useRef(1);
  const set = (key: number, patch: Partial<Row>) =>
    setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const lines = rows
    .filter((r) => r.sku)
    .map((r) => `${r.sku};${r.qty};${r.price}`)
    .join("\n");
  return (
    <ActionForm action={manualOrderAction} resetOnOk={false}>
      <div className="form-row">
        <div className="field">
          <label htmlFor="mo-company">Alıcı firma (B2B, isteğe bağlı)</label>
          <input id="mo-company" name="buyerCompany" maxLength={120} />
        </div>
        <div className="field">
          <label htmlFor="mo-ref">Müşterinin sipariş no</label>
          <input id="mo-ref" name="buyerReference" maxLength={60} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="mo-name">Teslim alacak kişi</label>
        <input id="mo-name" name="name" required maxLength={120} autoComplete="off" />
        <FieldError name="name" />
      </div>
      <div className="field">
        <label htmlFor="mo-street">Sokak ve numara</label>
        <input id="mo-street" name="street" required maxLength={160} autoComplete="off" />
        <FieldError name="street" />
      </div>
      <div className="form-row">
        <div className="field">
          <label htmlFor="mo-zip">Posta kodu</label>
          <input id="mo-zip" name="zip" required maxLength={10} autoComplete="off" />
          <FieldError name="zip" />
        </div>
        <div className="field">
          <label htmlFor="mo-city">Şehir</label>
          <input id="mo-city" name="city" required maxLength={80} autoComplete="off" />
          <FieldError name="city" />
        </div>
        <div className="field">
          <label htmlFor="mo-country">Ülke</label>
          <input
            id="mo-country"
            name="country"
            defaultValue="DE"
            maxLength={2}
            style={{ width: 70 }}
          />
          <FieldError name="country" />
        </div>
      </div>
      <fieldset className="asn-rows">
        <legend>Ürünler</legend>
        {rows.map((r, i) => (
          <div key={r.key} className="mo-row">
            <select
              aria-label={`Sipariş ürünü ${i + 1}`}
              value={r.sku}
              onChange={(e) => {
                const p = products.find((x) => x.sku === e.target.value);
                set(r.key, {
                  sku: e.target.value,
                  price:
                    r.price ||
                    (p?.priceCents ? (p.priceCents / 100).toFixed(2).replace(".", ",") : ""),
                });
              }}
            >
              <option value="">Ürün seçin</option>
              {products.map((p) => (
                <option key={p.sku} value={p.sku}>
                  {p.sku} · {p.name} (
                  {p.dropship ? "tedarikçiden" : `${p.available} kullanılabilir`})
                </option>
              ))}
            </select>
            <input
              aria-label={`Sipariş ürünü ${i + 1} adedi`}
              type="number"
              min={1}
              value={r.qty}
              onChange={(e) => set(r.key, { qty: e.target.value })}
            />
            <input
              aria-label={`Sipariş ürünü ${i + 1} birim fiyatı`}
              placeholder="Birim fiyat €"
              inputMode="decimal"
              value={r.price}
              onChange={(e) => set(r.key, { price: e.target.value })}
            />
            <button
              type="button"
              className="btn btn-o btn-sm"
              onClick={() => setRows((x) => (x.length > 1 ? x.filter((y) => y.key !== r.key) : x))}
              aria-label={`Satır ${i + 1} sil`}
            >
              ×
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn btn-o btn-sm"
          onClick={() => setRows((x) => [...x, empty(++seq.current)])}
        >
          + Ürün ekle
        </button>
        <FieldError name="lines" />
        <input type="hidden" name="lines" value={lines} />
      </fieldset>
      <Submit>Siparişi oluştur</Submit>
    </ActionForm>
  );
}

export function CommissionForm({ rates }: { rates: Record<ChannelKey, number> }) {
  const label: Record<ChannelKey, string> = {
    AMAZON: "Amazon.de",
    EBAY: "eBay.de",
    WEBSHOP: "Web mağaza (ödeme altyapısı)",
    MANUAL: "Elle / B2B",
  };
  return (
    <ActionForm action={commissionAction} resetOnOk={false}>
      <div className="form-row">
        {(Object.keys(label) as ChannelKey[]).map((k) => (
          <div className="field" key={k}>
            <label htmlFor={`com-${k}`}>{label[k]} (%)</label>
            <input
              id={`com-${k}`}
              name={k}
              inputMode="decimal"
              defaultValue={formatBps(rates[k]).slice(1)}
              style={{ width: 90 }}
            />
            <FieldError name={k} />
          </div>
        ))}
      </div>
      <Submit>Oranları kaydet</Submit>
    </ActionForm>
  );
}
