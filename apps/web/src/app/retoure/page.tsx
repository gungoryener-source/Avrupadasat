import type { Metadata } from "next";
import { RETURN_WINDOW_DAYS } from "@avrupadasat/core/returns";
import { LookupForm } from "./LookupForm";

export const metadata: Metadata = {
  title: "Rücksendung anmelden",
  robots: { index: false, follow: false },
};

export default function Retoure() {
  return (
    <main lang="de" className="wrap" style={{ maxWidth: 560, padding: "40px 20px" }}>
      <div className="card">
        <h1 style={{ marginTop: 0 }}>Rücksendung anmelden</h1>
        <p className="muted">
          Geben Sie Ihre Bestellnummer und die Postleitzahl der Lieferadresse ein. Eine Rücksendung
          kann innerhalb von {RETURN_WINDOW_DAYS} Tagen nach dem Versand angemeldet werden.
        </p>
        <LookupForm />
      </div>
      <p className="muted" style={{ fontSize: 12, marginTop: 16 }}>
        Ihre Angaben werden nur zur Abwicklung der Rücksendung verwendet.
      </p>
    </main>
  );
}
