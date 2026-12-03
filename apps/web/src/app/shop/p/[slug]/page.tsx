import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CATEGORY_LABEL_DE, deliveryTextDe, euroDe } from "@avrupadasat/core/shop";
import { shopProduct } from "@/server/shop";
import { addToCartAction } from "../../actions";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const p = await shopProduct((await params).slug);
  if (!p) return { title: "Nicht gefunden" };
  const path = `/shop/p/${p.slug}`;
  const desc = p.descriptionDe!.slice(0, 155);
  return {
    title: p.titleDe!,
    description:
      desc.length >= 40 ? desc : `${p.titleDe} – ${desc} Versand innerhalb Deutschlands.`,
    alternates: { canonical: path },
    openGraph: { url: path, locale: "de_DE", type: "website", title: p.titleDe! },
  };
}

export default async function ShopProduct({ params }: { params: Promise<{ slug: string }> }) {
  const p = await shopProduct((await params).slug);
  if (!p) notFound();
  const fromDe = p.shipFromDe && p.variants.some((v) => v.stockDe > 0);
  const bullets = (p.bulletsDe ?? "")
    .split("\n")
    .map((b) => b.trim())
    .filter(Boolean);
  const any = p.variants.find((v) => v.available > 0);
  const min = Math.min(...p.variants.map((v) => v.rrpCents));
  const max = Math.max(...p.variants.map((v) => v.rrpCents));
  return (
    <>
      <p className="shop-muted">
        <Link href="/shop">Alle Produkte</Link> · {CATEGORY_LABEL_DE[p.category] ?? p.category}
      </p>
      <div className="shop-pdp">
        <div>
          {p.imageCount > 0 ? (
            // eslint-disable-next-line @next/next/no-img-element -- öffentliches Katalogbild
            <img src={`/api/katalog-gorsel/${p.id}/0`} alt={p.titleDe!} />
          ) : (
            <div className="shop-noimg" />
          )}
          <div className="shop-thumbs">
            {Array.from({ length: Math.min(p.imageCount, 8) }, (_, i) => i)
              .slice(1)
              .map((i) => (
                // eslint-disable-next-line @next/next/no-img-element -- öffentliches Katalogbild
                <img
                  key={i}
                  src={`/api/katalog-gorsel/${p.id}/${i}`}
                  alt={`${p.titleDe} Bild ${i + 1}`}
                />
              ))}
          </div>
        </div>
        <div>
          <h1>{p.titleDe}</h1>
          <p className="shop-price">
            {min === max ? euroDe(min) : `${euroDe(min)} – ${euroDe(max)}`}
          </p>
          <p className="shop-muted">
            inkl. MwSt., zzgl. <Link href="/shop/versand">Versandkosten</Link> ·{" "}
            {deliveryTextDe(fromDe, p.handlingDays)}
          </p>
          {any ? (
            <form action={addToCartAction} className="shop-field" id="in-den-warenkorb">
              {p.variants.length > 1 ? (
                <label className="shop-field">
                  Variante
                  <select name="variantId" defaultValue={any.id}>
                    {p.variants.map((v) => (
                      <option key={v.id} value={v.id} disabled={v.available < 1}>
                        {v.optionLabel ?? v.vendorSku} – {euroDe(v.rrpCents)}
                        {v.available < 1 ? " (nicht lieferbar)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <input type="hidden" name="variantId" value={any.id} />
              )}
              <label className="shop-field" style={{ maxWidth: 120 }}>
                Menge
                <input name="quantity" type="number" min={1} max={10} defaultValue={1} />
              </label>
              <button className="shop-btn" type="submit">
                In den Warenkorb
              </button>
            </form>
          ) : (
            <p className="shop-alert">Derzeit nicht lieferbar.</p>
          )}
          {bullets.length > 0 && (
            <ul>
              {bullets.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <section className="shop-legal">
        <h2>Beschreibung</h2>
        <p style={{ whiteSpace: "pre-wrap" }}>{p.descriptionDe}</p>
        <h2>Produktsicherheit (GPSR)</h2>
        <p>
          Hersteller: {p.gpsrManufacturer}
          <br />
          Verantwortliche Person in der EU: {p.gpsrResponsible}
          {p.brand ? (
            <>
              <br />
              Marke: {p.brand}
            </>
          ) : null}
        </p>
        <p className="shop-muted">
          Herkunftsland: {p.originCountry === "TR" ? "Türkei" : p.originCountry}
        </p>
      </section>
    </>
  );
}
