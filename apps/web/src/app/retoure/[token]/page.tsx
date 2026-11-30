import type { Metadata } from "next";
import Link from "next/link";
import { MAX_PHOTOS, returnableOrder, verifyReturnToken } from "@/server/returns";
import { ReturnForm } from "./ReturnForm";

export const metadata: Metadata = {
  title: "Rücksendung anmelden",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function RetoureOrder({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const id = verifyReturnToken(token);
  const o = id ? await returnableOrder(id) : null;
  return (
    <main lang="de" className="wrap" style={{ maxWidth: 760, padding: "40px 20px" }}>
      <div className="card">
        {!o ? (
          <>
            <h1 style={{ marginTop: 0 }}>Sitzung abgelaufen</h1>
            <p className="muted">Bitte suchen Sie Ihre Bestellung erneut.</p>
            <Link className="btn btn-p" href="/retoure">
              Zur Suche
            </Link>
          </>
        ) : (
          <>
            <div className="k">Bestellung {o.orderNo}</div>
            <h1 style={{ margin: "6px 0 4px" }}>Rücksendung anmelden</h1>
            <p className="muted">
              Verkäufer: {o.seller}. Wählen Sie die Artikel und den Grund der Rücksendung.
            </p>
            {o.previous.length > 0 && (
              <p className="note">
                Bereits angemeldet: {o.previous.map((p) => p.rmaCode).join(", ")}
              </p>
            )}
            <ReturnForm token={token} lines={o.lines} maxPhotos={MAX_PHOTOS} />
          </>
        )}
      </div>
    </main>
  );
}
