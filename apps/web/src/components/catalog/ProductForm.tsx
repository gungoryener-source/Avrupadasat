"use client";
import { startTransition, useActionState, useState } from "react";
import { CATEGORY_LABEL, productCategories } from "@avrupadasat/core/categories";

export type CatalogSaveState =
  { ok: true; message: string } | { ok: false; error: string; problems?: string[] } | undefined;

export type ProductFormValues = {
  title: string;
  descriptionTr: string;
  category: string;
  brand: string;
  hsCode: string;
  gpsrManufacturer: string;
  gpsrResponsible: string;
  shipFromTr: boolean;
  shipFromDe: boolean;
  handlingDays: number;
  variants: {
    vendorSku: string;
    optionLabel: string;
    ean: string;
    wholesale: string;
    rrp: string;
    moq: number;
    stock: number;
    weightGrams: number | "";
  }[];
};

export const EMPTY_PRODUCT: ProductFormValues = {
  title: "",
  descriptionTr: "",
  category: "",
  brand: "",
  hsCode: "",
  gpsrManufacturer: "",
  gpsrResponsible: "",
  shipFromTr: true,
  shipFromDe: false,
  handlingDays: 2,
  variants: [
    {
      vendorSku: "",
      optionLabel: "",
      ean: "",
      wholesale: "",
      rrp: "",
      moq: 1,
      stock: 0,
      weightGrams: "",
    },
  ],
};

/** Tedarikçi ve ekip için ortak ürün formu; varyant satırları istemcide eklenip çıkarılır */
export function ProductForm({
  action,
  initial = EMPTY_PRODUCT,
  hidden = {},
  submitLabel = "Kaydet",
  note,
}: {
  action: (s: CatalogSaveState, fd: FormData) => Promise<CatalogSaveState>;
  initial?: ProductFormValues;
  hidden?: Record<string, string>;
  submitLabel?: string;
  note?: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [rows, setRows] = useState(() => initial.variants.map((v, i) => ({ ...v, key: i })));
  const [next, setNext] = useState(initial.variants.length);
  return (
    <form
      className="form"
      id="urun-formu"
      // Elle gönderim: React'in hata sonrası formu sıfırlamasını önler (girilen bilgiler kaybolmaz)
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}
    >
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {state?.ok === true && (
        <p className="alert-ok" role="status">
          {state.message}
        </p>
      )}
      {state?.ok === false && (
        <div className="alert-err" role="alert">
          {state.error}
          {state.problems && state.problems.length > 0 && (
            <ul>
              {state.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <fieldset>
        <legend>Ürün</legend>
        <div className="field">
          <label htmlFor="p-title">Ürün adı (Türkçe)</label>
          <input
            id="p-title"
            name="title"
            required
            minLength={3}
            maxLength={150}
            defaultValue={initial.title}
          />
        </div>
        <div className="field">
          <label htmlFor="p-desc">Açıklama (Türkçe; Almanca metin onaydan sonra hazırlanır)</label>
          <textarea
            id="p-desc"
            name="descriptionTr"
            rows={6}
            required
            minLength={20}
            maxLength={5000}
            defaultValue={initial.descriptionTr}
          />
        </div>
        <div className="g3">
          <div className="field">
            <label htmlFor="p-cat">Kategori</label>
            <select id="p-cat" name="category" required defaultValue={initial.category}>
              <option value="" disabled>
                Seçin
              </option>
              {productCategories.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="p-brand">Marka</label>
            <input id="p-brand" name="brand" maxLength={80} defaultValue={initial.brand} />
          </div>
          <div className="field">
            <label htmlFor="p-hs">GTİP kodu</label>
            <input
              id="p-hs"
              name="hsCode"
              inputMode="numeric"
              maxLength={14}
              defaultValue={initial.hsCode}
            />
          </div>
        </div>
      </fieldset>
      <fieldset>
        <legend>Ürün güvenliği (GPSR)</legend>
        <div className="g2">
          <div className="field">
            <label htmlFor="p-man">Üretici: unvan, posta adresi, e-posta</label>
            <textarea
              id="p-man"
              name="gpsrManufacturer"
              rows={2}
              required
              minLength={5}
              maxLength={300}
              defaultValue={initial.gpsrManufacturer}
            />
          </div>
          <div className="field">
            <label htmlFor="p-resp">AB sorumlu kişi (varsa)</label>
            <textarea
              id="p-resp"
              name="gpsrResponsible"
              rows={2}
              maxLength={300}
              defaultValue={initial.gpsrResponsible}
            />
          </div>
        </div>
      </fieldset>
      <fieldset>
        <legend>Gönderim</legend>
        <label className="check">
          <input type="checkbox" name="shipFromTr" defaultChecked={initial.shipFromTr} />
          <span>Türkiye&apos;den doğrudan alıcıya gönderiyorum</span>
        </label>
        <label className="check">
          <input type="checkbox" name="shipFromDe" defaultChecked={initial.shipFromDe} />
          <span>Almanya deposunda stok tutuyorum / tutacağım</span>
        </label>
        <div className="field" style={{ maxWidth: 240 }}>
          <label htmlFor="p-hd">Hazırlık süresi (iş günü)</label>
          <input
            id="p-hd"
            name="handlingDays"
            type="number"
            min={1}
            max={30}
            required
            defaultValue={initial.handlingDays}
          />
        </div>
      </fieldset>
      <fieldset>
        <legend>Varyantlar ve fiyat</legend>
        <p className="muted">
          Toptan fiyat: satıcının size ödeyeceği KDV&apos;siz tutar (€). Önerilen satış fiyatı:
          Almanya&apos;da tüketiciye KDV dahil fiyat (€).
        </p>
        <input type="hidden" name="variantCount" value={next} />
        <div style={{ overflowX: "auto" }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Seçenek</th>
                <th>EAN</th>
                <th>Toptan €</th>
                <th>Önerilen €</th>
                <th>Min. adet</th>
                <th>Stok</th>
                <th>Ağırlık gr</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const n = (f: string) => `v${r.key}_${f}`;
                return (
                  <tr key={r.key}>
                    <td>
                      <input
                        name={n("vendorSku")}
                        aria-label="SKU"
                        required
                        maxLength={64}
                        defaultValue={r.vendorSku}
                        size={10}
                      />
                    </td>
                    <td>
                      <input
                        name={n("optionLabel")}
                        aria-label="Seçenek"
                        maxLength={120}
                        defaultValue={r.optionLabel}
                        size={10}
                        placeholder="ör. Kırmızı / M"
                      />
                    </td>
                    <td>
                      <input
                        name={n("ean")}
                        aria-label="EAN"
                        inputMode="numeric"
                        maxLength={14}
                        defaultValue={r.ean}
                        size={12}
                      />
                    </td>
                    <td>
                      <input
                        name={n("wholesale")}
                        aria-label="Toptan fiyat"
                        required
                        inputMode="decimal"
                        defaultValue={r.wholesale}
                        size={6}
                      />
                    </td>
                    <td>
                      <input
                        name={n("rrp")}
                        aria-label="Önerilen satış fiyatı"
                        required
                        inputMode="decimal"
                        defaultValue={r.rrp}
                        size={6}
                      />
                    </td>
                    <td>
                      <input
                        name={n("moq")}
                        aria-label="Minimum adet"
                        type="number"
                        min={1}
                        defaultValue={r.moq}
                        style={{ width: 70 }}
                      />
                    </td>
                    <td>
                      <input
                        name={n("stock")}
                        aria-label="Stok"
                        type="number"
                        min={0}
                        required
                        defaultValue={r.stock}
                        style={{ width: 80 }}
                      />
                    </td>
                    <td>
                      <input
                        name={n("weightGrams")}
                        aria-label="Ağırlık"
                        type="number"
                        min={1}
                        required
                        defaultValue={r.weightGrams}
                        style={{ width: 80 }}
                      />
                    </td>
                    <td>
                      {rows.length > 1 && (
                        <button
                          type="button"
                          className="btn btn-o btn-sm"
                          onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                        >
                          Sil
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length < 50 && (
          <button
            type="button"
            className="btn btn-o btn-sm"
            onClick={() => {
              setRows((rs) => [...rs, { ...EMPTY_PRODUCT.variants[0]!, key: next }]);
              setNext((k) => k + 1);
            }}
          >
            + Varyant ekle
          </button>
        )}
      </fieldset>
      {note && <p className="muted">{note}</p>}
      <button type="submit" className="btn" disabled={pending} aria-busy={pending}>
        {pending ? "Kaydediliyor…" : submitLabel}
      </button>
    </form>
  );
}
