import { notFound } from "next/navigation";
import { company } from "@avrupadasat/core/company.config";
import { isDemo } from "@avrupadasat/core/demo";
import {
  agb,
  datenschutzShop,
  type LegalSection,
  musterWiderrufsformular,
  SHOP_LEGAL_REVIEWED,
  versandUndZahlung,
  widerrufsbelehrung,
} from "@avrupadasat/core/shop-legal";

const PAGES: Record<string, { title: string; description: string; body: () => LegalSection[] }> = {
  agb: {
    title: "Allgemeine Geschäftsbedingungen",
    description:
      "Allgemeine Geschäftsbedingungen für Bestellungen im Shop: Vertragsschluss, Preise, Lieferung, Zahlung.",
    body: () => agb(company()),
  },
  widerruf: {
    title: "Widerrufsbelehrung",
    description:
      "Widerrufsbelehrung und Muster-Widerrufsformular: 14 Tage Widerrufsrecht für Verbraucher.",
    body: () => [
      ...widerrufsbelehrung(company()),
      { h: "Muster-Widerrufsformular", p: musterWiderrufsformular(company()) },
    ],
  },
  datenschutz: {
    title: "Datenschutzhinweise für den Shop",
    description:
      "Wie wir Ihre Daten bei Bestellungen im Shop verarbeiten und welche Rechte Sie haben.",
    body: () => datenschutzShop(company()),
  },
  versand: {
    title: "Versand und Zahlung",
    description:
      "Versandkosten, Lieferzeiten und Zahlungsarten für Bestellungen im Shop innerhalb Deutschlands.",
    body: () => versandUndZahlung(),
  },
};

export function generateStaticParams() {
  return Object.keys(PAGES).map((legal) => ({ legal }));
}

export async function generateMetadata({ params }: { params: Promise<{ legal: string }> }) {
  const legal = (await params).legal;
  const p = PAGES[legal];
  if (!p) return { title: "Nicht gefunden" };
  return {
    title: p.title,
    description: p.description,
    alternates: { canonical: `/shop/${legal}` },
    openGraph: { url: `/shop/${legal}`, locale: "de_DE", type: "website" },
  };
}

export default async function ShopLegal({ params }: { params: Promise<{ legal: string }> }) {
  const p = PAGES[(await params).legal];
  if (!p) notFound();
  return (
    <article className="shop-legal" style={{ maxWidth: 760 }}>
      <h1>{p.title}</h1>
      {!SHOP_LEGAL_REVIEWED && isDemo() && (
        <p className="shop-draft">Entwurf – wird vor Veröffentlichung rechtlich geprüft.</p>
      )}
      {p.body().map((s) => (
        <section key={s.h}>
          <h2>{s.h}</h2>
          {s.p.map((x) => (
            <p key={x}>{x}</p>
          ))}
        </section>
      ))}
    </article>
  );
}
