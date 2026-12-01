"use client";
import { useActionState, useState } from "react";
import { AUTHORITY_STATEMENT } from "@avrupadasat/core/contract";
import { Submit } from "@/components/Submit";
import { acceptQuoteAction } from "./actions";

/** Kontrollü alanlar: hata sonrası React form sıfırlamasında yazılanlar kaybolmaz */
export function AcceptForm({ token, companyName }: { token: string; companyName: string }) {
  const [state, action] = useActionState(acceptQuoteAction, undefined);
  const [f, setF] = useState({ name: "", title: "", legalName: companyName, address: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF((p) => ({ ...p, [k]: e.target.value }));
  if (state?.ok) {
    return (
      <p className="alert-ok" role="status">
        Teşekkürler! Teklif onaylandı. Onay kopyası ve müşteri paneli davetiniz birkaç dakika içinde
        e-postanıza gelecek.
      </p>
    );
  }
  return (
    <form
      action={action}
      className="form"
      style={{ borderTop: "1px solid var(--line)", paddingTop: 18 }}
    >
      <h2 style={{ margin: 0, fontSize: 20 }}>Çevrimiçi onay</h2>
      {state?.error && (
        <p className="alert-err" role="alert">
          {state.error}
        </p>
      )}
      <input type="hidden" name="token" value={token} />
      <div className="field">
        <label htmlFor="legalName">Firmanın ticaret unvanı</label>
        <input
          id="legalName"
          name="legalName"
          required
          minLength={2}
          maxLength={200}
          value={f.legalName}
          onChange={set("legalName")}
        />
      </div>
      <div className="field">
        <label htmlFor="address">Firma adresi</label>
        <input
          id="address"
          name="address"
          autoComplete="street-address"
          required
          minLength={8}
          maxLength={300}
          value={f.address}
          onChange={set("address")}
        />
      </div>
      <div className="g2">
        <div className="field">
          <label htmlFor="name">Firma adına onaylayan (ad soyad)</label>
          <input
            id="name"
            name="name"
            autoComplete="name"
            required
            minLength={3}
            maxLength={120}
            value={f.name}
            onChange={set("name")}
          />
        </div>
        <div className="field">
          <label htmlFor="title">Unvanı (isteğe bağlı)</label>
          <input
            id="title"
            name="title"
            autoComplete="organization-title"
            maxLength={80}
            value={f.title}
            onChange={set("title")}
          />
        </div>
      </div>
      <label className="check">
        <input type="checkbox" name="authorized" required />
        <span>{AUTHORITY_STATEMENT}</span>
      </label>
      <label className="check">
        <input type="checkbox" name="terms" required />
        <span>
          Teklifi,{" "}
          <a href="/hizmet-sartlari" target="_blank">
            hizmet şartlarını
          </a>{" "}
          ve{" "}
          <a href="/avv" target="_blank">
            veri işleme sözleşmesini (AVV)
          </a>{" "}
          kabul ediyorum. Onay zamanı, IP adresi ve kabul edilen metinlerin sürümü sözleşme kaydı
          olarak saklanır.
        </span>
      </label>
      <Submit pendingText="Onaylanıyor…">Teklifi onayla</Submit>
    </form>
  );
}
