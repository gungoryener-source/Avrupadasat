"use client";
import { useState } from "react";
import {
  COMPANY_FIELD_HINT,
  COMPANY_FIELD_LABEL,
  STEP_FIELDS,
  type CompanyField,
  type RegistrationStepKey,
} from "@avrupadasat/core/registration";
import { STEP_LABEL, STEP_STATUS } from "@avrupadasat/core/labels";
import { ActionForm, FieldError } from "@/components/panel/ActionForm";
import { Submit } from "@/components/Submit";
import { updateRegistrationAction } from "../../../ops-actions";

/**
 * Kayıt adımı formu: "Tamam" seçilince adımın resmî değer alanları açılır ve zorunlu olur.
 * Değerler şirket kaydına yazılır (Şirketim / Vergi ile aynı kaynak).
 */
export function RegistrationStepForm({
  tenantId,
  step,
  status,
  note,
  values,
  taxHint,
}: {
  tenantId: string;
  step: RegistrationStepKey;
  status: keyof typeof STEP_STATUS;
  note: string | null;
  values: Partial<Record<CompanyField, string>>;
  /** Kayıtlı vergi no (maskeli); şifreli alan formda gösterilmez */
  taxHint?: string | null;
}) {
  const [sel, setSel] = useState(status);
  const fields = STEP_FIELDS[step] as readonly CompanyField[];
  const has = (f: CompanyField) => !!values[f] || (f === "taxNumber" && !!taxHint);
  const showFields = fields.length > 0 && (sel === "TAMAM" || fields.some(has));
  return (
    <ActionForm action={updateRegistrationAction} className="form reg-form" resetOnOk={false}>
      <input type="hidden" name="tenantId" value={tenantId} />
      <input type="hidden" name="step" value={step} />
      <div className="row-actions">
        {/* Denetimsiz + key: React form sıfırlaması (eylem sonrası) seçimi "Bekliyor"a döndürmesin */}
        <select
          key={sel}
          name="status"
          defaultValue={sel}
          onChange={(e) => setSel(e.target.value as keyof typeof STEP_STATUS)}
          aria-label={`${STEP_LABEL[step]} durumu`}
        >
          {Object.entries(STEP_STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <input
          name="note"
          defaultValue={note ?? ""}
          placeholder="Not (müşteri görür)"
          aria-label="Not"
          maxLength={500}
          style={{ flex: 1, minWidth: 120 }}
        />
        <Submit className="btn btn-o btn-sm" pendingText="…">
          Kaydet
        </Submit>
      </div>
      {showFields && (
        <div className="reg-fields">
          {fields.map((f) => (
            <div className="field" key={f}>
              <label htmlFor={`${step}-${f}`}>
                {COMPANY_FIELD_LABEL[f]}
                {sel === "TAMAM" && !has(f) && <span aria-hidden> *</span>}
              </label>
              <input
                id={`${step}-${f}`}
                name={`v_${f}`}
                type={f === "registeredAt" ? "date" : "text"}
                defaultValue={values[f] ?? ""}
                placeholder={
                  f === "taxNumber" && taxHint
                    ? `Kayıtlı: ${taxHint} — değiştirmek için yazın`
                    : COMPANY_FIELD_HINT[f]
                }
                required={sel === "TAMAM" && !has(f)}
                autoComplete="off"
              />
              <FieldError name={f} />
            </div>
          ))}
        </div>
      )}
    </ActionForm>
  );
}
