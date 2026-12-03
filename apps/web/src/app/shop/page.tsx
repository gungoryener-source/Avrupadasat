import Link from "next/link";
import { CATEGORY_LABEL_DE, euroDe } from "@avrupadasat/core/shop";
import { shopProducts } from "@/server/shop";

export const metadata = {
  title: "Produkte aus der Türkei",
  description:
    "Handverlesene Produkte von geprüften Herstellern aus der Türkei – Versand innerhalb Deutschlands.",
  alternates: { canonical: "/shop" },
  openGraph: { url: "/shop", locale: "de_DE", type: "website" },
};

export default async function ShopHome({
  searchParams,
}: {
  searchParams: Promise<{ kategorie?: string; q?: string }>;
}) {
  const sp = await searchParams;
  const category = sp.kategorie && sp.kategorie in CATEGORY_LABEL_DE ? sp.kategorie : undefined;
  const rows = await shopProducts({ category, q: sp.q });
  return (
    <>
      <h1>Produkte von Herstellern aus der Türkei</h1>
      <p className="shop-muted">
        Jedes Produkt wird vor der Aufnahme geprüft (Herstellerangaben, Produktsicherheit).
        Verkäufer ist der Shop-Betreiber laut Impressum.
      </p>
      <form className="shop-top" style={{ padding: "8px 0", border: 0 }} role="search">
        <input name="q" defaultValue={sp.q} placeholder="Suchen" aria-label="Produkte suchen" />
        <select name="kategorie" defaultValue={category ?? ""} aria-label="Kategorie">
          <option value="">Alle Kategorien</option>
          {Object.entries(CATEGORY_LABEL_DE).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <button className="shop-btn2" type="submit">
          Filtern
        </button>
      </form>
      {rows.length === 0 ? (
        <p className="shop-muted">Derzeit sind keine Produkte verfügbar.</p>
      ) : (
        <div className="shop-grid">
          {rows.map((p) => (
            <Link key={p.id} href={`/shop/p/${p.slug}`} className="shop-card">
              {p.hasImage ? (
                // eslint-disable-next-line @next/next/no-img-element -- öffentliches Katalogbild
                <img src={`/api/katalog-gorsel/${p.id}/0`} alt={p.title} loading="lazy" />
              ) : (
                <div className="shop-noimg" />
              )}
              <b>{p.title}</b>
              <span className="shop-price">ab {euroDe(p.fromCents)}</span>
              <span className="shop-muted">
                inkl. MwSt., zzgl. Versand ·{" "}
                {p.inStock
                  ? p.fromDe
                    ? "Lieferung 2–4 Werktage"
                    : "lieferbar"
                  : "derzeit nicht lieferbar"}
              </span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
