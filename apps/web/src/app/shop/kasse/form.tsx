"use client";
import Link from "next/link";
import { startTransition, useActionState } from "react";
import { checkoutAction, type CheckoutState } from "../actions";

function F({
  name,
  label,
  fe,
  ...rest
}: { name: string; label: string; fe?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="shop-field">
      {label}
      <input name={name} aria-invalid={!!fe} {...rest} />
      {fe && <span className="shop-err">{fe}</span>}
    </label>
  );
}

export function CheckoutForm({ totalLabel }: { totalLabel: string }) {
  const [state, action, pending] = useActionState<CheckoutState, FormData>(
    checkoutAction,
    undefined,
  );
  const fe = state?.fieldErrors ?? {};
  return (
    <form
      id="kasse"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      {state?.error && <p className="shop-alert">{state.error}</p>}
      <h2>Lieferadresse</h2>
      <div className="shop-2">
        <F name="firstName" label="Vorname" required autoComplete="given-name" fe={fe.firstName} />
        <F name="lastName" label="Nachname" required autoComplete="family-name" fe={fe.lastName} />
      </div>
      <F
        name="street"
        label="Straße und Hausnummer"
        required
        autoComplete="street-address"
        fe={fe.street}
      />
      <div className="shop-2">
        <F
          name="zip"
          label="PLZ"
          required
          inputMode="numeric"
          pattern="\d{5}"
          autoComplete="postal-code"
          fe={fe.zip}
        />
        <F name="city" label="Ort" required autoComplete="address-level2" fe={fe.city} />
      </div>
      <label className="shop-field">
        Land
        <select name="country" defaultValue="DE">
          <option value="DE">Deutschland</option>
        </select>
      </label>
      <F
        name="email"
        label="E-Mail (für Bestellbestätigung)"
        type="email"
        required
        autoComplete="email"
        fe={fe.email}
      />
      <F
        name="phone"
        label="Telefon (optional, für Rückfragen des Versanddienstleisters)"
        type="tel"
        autoComplete="tel"
      />
      <label style={{ display: "flex", gap: 8, alignItems: "flex-start", margin: "12px 0" }}>
        <input type="checkbox" name="acceptTerms" required />
        <span>
          Ich habe die{" "}
          <Link href="/shop/agb" target="_blank">
            AGB
          </Link>{" "}
          gelesen und die{" "}
          <Link href="/shop/widerruf" target="_blank">
            Widerrufsbelehrung
          </Link>{" "}
          sowie die{" "}
          <Link href="/shop/datenschutz" target="_blank">
            Datenschutzhinweise
          </Link>{" "}
          zur Kenntnis genommen.
        </span>
      </label>
      {fe.acceptTerms && <p className="shop-err">{fe.acceptTerms}</p>}
      <p>
        Gesamtbetrag: <b>{totalLabel}</b> (inkl. MwSt. und Versand)
      </p>
      <button type="submit" className="shop-btn" disabled={pending} aria-busy={pending}>
        {pending ? "Bitte warten…" : "Zahlungspflichtig bestellen"}
      </button>
      <p className="shop-note">Sie werden anschließend zur Zahlung weitergeleitet.</p>
    </form>
  );
}
