/** Ürün kartı formu (müşteri ve ekip paneli ortak): gümrük, lojistik, fiyat, GPSR */
import { CATEGORY_LABEL, productCategories } from "@avrupadasat/core/categories";
import { formatCents, PRODUCT_FIELD_LABEL as L } from "@avrupadasat/core/product";
import { ActionForm, FieldError } from "@/components/panel/ActionForm";
import { Submit } from "@/components/Submit";

type State = { ok?: string; error?: string; fieldErrors?: Record<string, string> } | undefined;

export interface ProductCardValues {
  id: string;
  hsCode: string | null;
  originCountry: string | null;
  netWeightG: number | null;
  grossWeightG: number | null;
  lengthMm: number | null;
  widthMm: number | null;
  heightMm: number | null;
  costCents: number | null;
  priceCents: number | null;
  gpsrManufacturer: string | null;
  gpsrResponsible: string | null;
  gpsrWarnings: string | null;
  category: string | null;
}

function F({
  name,
  value,
  type = "text",
  placeholder,
  inputMode,
}: {
  name: keyof typeof L;
  value: string | number | null;
  type?: string;
  placeholder?: string;
  inputMode?: "numeric" | "decimal";
}) {
  return (
    <div className="field">
      <label htmlFor={`pc-${name}`}>{L[name]}</label>
      <input
        id={`pc-${name}`}
        name={name}
        type={type}
        inputMode={inputMode}
        defaultValue={value ?? ""}
        placeholder={placeholder}
        autoComplete="off"
      />
      <FieldError name={name} />
    </div>
  );
}

export function ProductCardForm({
  item,
  action,
  hidden,
}: {
  item: ProductCardValues;
  action: (s: State, fd: FormData) => Promise<State>;
  hidden?: Record<string, string>;
}) {
  return (
    <ActionForm action={action} resetOnOk={false}>
      <input type="hidden" name="id" value={item.id} />
      {Object.entries(hidden ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <fieldset className="pc-group">
        <legend>Gümrük</legend>
        <div className="form-row">
          <F name="hsCode" value={item.hsCode} placeholder="6302 60 00" inputMode="numeric" />
          <F name="originCountry" value={item.originCountry} placeholder="TR" />
          <div className="field">
            <label htmlFor="pc-category">{L.category}</label>
            <select id="pc-category" name="category" defaultValue={item.category ?? ""}>
              <option value="">Seçilmedi</option>
              {productCategories.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c]}
                </option>
              ))}
            </select>
            <FieldError name="category" />
          </div>
        </div>
      </fieldset>
      <fieldset className="pc-group">
        <legend>Ağırlık ve ölçüler</legend>
        <div className="form-row">
          <F name="netWeightG" value={item.netWeightG} type="number" />
          <F name="grossWeightG" value={item.grossWeightG} type="number" />
          <F name="lengthMm" value={item.lengthMm} type="number" />
          <F name="widthMm" value={item.widthMm} type="number" />
          <F name="heightMm" value={item.heightMm} type="number" />
        </div>
      </fieldset>
      <fieldset className="pc-group">
        <legend>Fiyat (€, KDV hariç)</legend>
        <div className="form-row">
          <F
            name="costCents"
            value={formatCents(item.costCents)}
            placeholder="0,00"
            inputMode="decimal"
          />
          <F
            name="priceCents"
            value={formatCents(item.priceCents)}
            placeholder="0,00"
            inputMode="decimal"
          />
        </div>
      </fieldset>
      <fieldset className="pc-group">
        <legend>Ürün güvenliği (GPSR)</legend>
        <F
          name="gpsrManufacturer"
          value={item.gpsrManufacturer}
          placeholder="Üretici adı, adresi"
        />
        <F name="gpsrResponsible" value={item.gpsrResponsible} placeholder="AB sorumlu kişi" />
        <div className="field">
          <label htmlFor="pc-gpsrWarnings">{L.gpsrWarnings}</label>
          <textarea
            id="pc-gpsrWarnings"
            name="gpsrWarnings"
            rows={2}
            defaultValue={item.gpsrWarnings ?? ""}
            maxLength={1000}
          />
          <FieldError name="gpsrWarnings" />
        </div>
      </fieldset>
      <div>
        <Submit className="btn btn-o" pendingText="Kaydediliyor…">
          Ürün kartını kaydet
        </Submit>
      </div>
    </ActionForm>
  );
}

/** FormData → ürün alanları (yalnız formda olanlar) */
export const PRODUCT_FORM_KEYS = [
  "hsCode",
  "originCountry",
  "netWeightG",
  "grossWeightG",
  "lengthMm",
  "widthMm",
  "heightMm",
  "costCents",
  "priceCents",
  "gpsrManufacturer",
  "gpsrResponsible",
  "gpsrWarnings",
  "category",
] as const;
