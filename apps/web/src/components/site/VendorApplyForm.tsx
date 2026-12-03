"use client";
import { startTransition, useActionState } from "react";
import { applyVendorAction, type VendorApplyState } from "@/app/(site)/tedarikci-ol/actions";
import { FormGuard } from "@/components/FormGuard";

function F({
  id,
  label,
  fe,
  ...rest
}: { id: string; label: string; fe?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="field">
      <label htmlFor={`va-${id}`}>{label}</label>
      <input id={`va-${id}`} name={id} aria-invalid={!!fe} {...rest} />
      {fe && <span className="err">{fe}</span>}
    </div>
  );
}

export function VendorApplyForm() {
  const [state, action, pending] = useActionState<VendorApplyState, FormData>(
    applyVendorAction,
    undefined,
  );
  if (state?.ok)
    return (
      <div className="alert-ok" role="status" style={{ padding: 20 }}>
        <b>Başvurunuz alındı.</b> Ekibimiz firmanızı inceleyip iki iş günü içinde e-postayla dönüş
        yapacak. Onaylanırsa hesabınızı açmanız için bir bağlantı göndereceğiz.
      </div>
    );
  const fe = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  return (
    <form
      className="form"
      id="tedarikci-basvuru"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      {state && !state.ok && state.error && <p className="alert-err">{state.error}</p>}
      <div className="g2">
        <F
          id="name"
          label="Firma / marka adı"
          required
          minLength={2}
          maxLength={120}
          fe={fe.name}
        />
        <F
          id="legalName"
          label="Ticaret unvanı"
          required
          minLength={2}
          maxLength={200}
          fe={fe.legalName}
        />
        <F id="taxId" label="Vergi numarası (isteğe bağlı)" maxLength={30} fe={fe.taxId} />
        <F id="city" label="Şehir" required maxLength={80} fe={fe.city} />
        <F
          id="contactName"
          label="Yetkili adı soyadı"
          required
          maxLength={120}
          fe={fe.contactName}
        />
        <F id="email" label="E-posta" type="email" required autoComplete="email" fe={fe.email} />
        <F id="phone" label="Telefon" type="tel" required autoComplete="tel" fe={fe.phone} />
        <F
          id="webAddress"
          label="Web sitesi (isteğe bağlı)"
          type="url"
          placeholder="https://"
          fe={fe.website}
        />
      </div>
      <div className="field">
        <label htmlFor="va-description">Ürün gamınız (kısa)</label>
        <textarea id="va-description" name="description" rows={4} maxLength={2000} />
      </div>
      <label className="check">
        <input type="checkbox" name="consentKvkk" required />
        <span>
          <a href="/kvkk" target="_blank" rel="noopener">
            KVKK aydınlatma metnini
          </a>{" "}
          okudum; verilerimin başvurumun değerlendirilmesi için işlenmesini kabul ediyorum.
        </span>
      </label>
      {fe.consentKvkk && <span className="err">{fe.consentKvkk}</span>}
      <label className="check">
        <input type="checkbox" name="consentTerms" required />
        <span>
          <a href="/tedarikci-sartlari" target="_blank" rel="noopener">
            Dropship tedarikçi şartlarını
          </a>{" "}
          okudum ve kabul ediyorum.
        </span>
      </label>
      {fe.consentTerms && <span className="err">{fe.consentTerms}</span>}
      <FormGuard resetKey={state} />
      <button type="submit" className="btn" disabled={pending} aria-busy={pending}>
        {pending ? "Gönderiliyor…" : "Tedarikçi başvurusu yap"}
      </button>
    </form>
  );
}
