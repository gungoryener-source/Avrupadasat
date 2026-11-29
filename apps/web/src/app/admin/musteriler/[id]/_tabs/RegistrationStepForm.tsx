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
  ibanHint,
  dueAt,
  assigneeId,
  documentId,
  notRequired,
  staff,
  docs,
}: {
  tenantId: string;
  step: RegistrationStepKey;
  status: keyof typeof STEP_STATUS;
  note: string | null;
  values: Partial<Record<CompanyField, string>>;
  /** Kayıtlı vergi no (maskeli); şifreli alan formda gösterilmez */
  taxHint?: string | null;
  /** Kayıtlı IBAN (maskeli) */
  ibanHint?: string | null;
  dueAt: string;
  assigneeId: string | null;
  documentId: string | null;
  notRequired: boolean;
  staff: { value: string; label: string }[];
  docs: { value: string; label: string }[];
}) {
  const [sel, setSel] = useState(status);
  const fields = STEP_FIELDS[step] as readonly CompanyField[];
  const has = (f: CompanyField) =>
    !!values[f] || (f === "taxNumber" && !!taxHint) || (f === "iban" && !!ibanHint);
  const hint = (f: CompanyField) =>
    f === "taxNumber" && taxHint
      ? `Kayıtlı: ${taxHint} — değiştirmek için yazın`
      : f === "iban" && ibanHint
        ? `Kayıtlı: ${ibanHint} — değiştirmek için yazın`
        : COMPANY_FIELD_HINT[f];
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
                placeholder={hint(f)}
                required={sel === "TAMAM" && !has(f)}
                autoComplete="off"
              />
              <FieldError name={f} />
            </div>
          ))}
        </div>
      )}
      <details className="reg-more">
        <summary>Tarih, sorumlu ve belge</summary>
        <div className="reg-fields">
          <div className="field">
            <label htmlFor={`${step}-due`}>Hedef tarih</label>
            <input id={`${step}-due`} name="dueAt" type="date" defaultValue={dueAt} />
          </div>
          <div className="field">
            <label htmlFor={`${step}-as`}>Sorumlu</label>
            <select id={`${step}-as`} name="assigneeId" defaultValue={assigneeId ?? ""}>
              <option value="">Atanmadı</option>
              {staff.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${step}-doc`}>Belge</label>
            <select id={`${step}-doc`} name="documentId" defaultValue={documentId ?? ""}>
              <option value="">Bağlı belge yok</option>
              {docs.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <input type="hidden" name="notRequiredField" value="1" />
          <label className="chk" style={{ alignSelf: "end" }}>
            <input type="checkbox" name="notRequired" defaultChecked={notRequired} /> Bu firmada
            gerekli değil
          </label>
        </div>
      </details>
    </ActionForm>
  );
}
