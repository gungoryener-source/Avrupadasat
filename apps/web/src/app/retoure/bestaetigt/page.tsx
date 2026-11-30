import type { Metadata } from "next";
import { warehouseAddress } from "@/server/fulfillment";

export const metadata: Metadata = {
  title: "Rücksendung angemeldet",
  robots: { index: false, follow: false },
};

export default async function Bestaetigt({
  searchParams,
}: {
  searchParams: Promise<{ rma?: string }>;
}) {
  const { rma } = await searchParams;
  const code = rma && /^R-[2-9A-HJ-NP-Z]{8}$/.test(rma) ? rma : null;
  return (
    <main lang="de" className="wrap" style={{ maxWidth: 560, padding: "40px 20px" }}>
      <div className="card">
        <h1 style={{ marginTop: 0 }}>Rücksendung angemeldet</h1>
        {code && (
          <p>
            Ihre Rücksendenummer:{" "}
            <b className="mono" style={{ fontSize: 20 }}>
              {code}
            </b>
          </p>
        )}
        <ol style={{ paddingLeft: 18, lineHeight: 1.7 }}>
          <li>Verpacken Sie die Artikel sicher, möglichst in der Originalverpackung.</li>
          <li>
            Schreiben Sie die Rücksendenummer gut lesbar auf das Paket oder legen Sie einen Zettel
            bei.
          </li>
          <li>
            Senden Sie das Paket an: <b>{warehouseAddress()}</b>
          </li>
        </ol>
        <p className="muted" style={{ fontSize: 13 }}>
          Sobald das Paket bei uns eingegangen und geprüft ist, informiert Sie der Verkäufer über
          die Erstattung. Bitte notieren Sie sich die Rücksendenummer.
        </p>
      </div>
    </main>
  );
}
