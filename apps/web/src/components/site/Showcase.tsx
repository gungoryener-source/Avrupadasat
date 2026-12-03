"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CATEGORY_LABEL, type ProductCategory } from "@avrupadasat/core/categories";

type Item = {
  id: string;
  title: string;
  category: string;
  hasImage: boolean;
  rrpCents: number;
  wholesaleCents?: number;
  fromDe: boolean;
  shopSlug?: string;
};
type Data = { items: Item[]; products: number; vendors: number; seller: boolean };

const eur = (c: number) =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency: "EUR" }).format(c / 100);

/**
 * Dropship vitrini: tedarikçiler ürün yükleyip ekip onayladıkça otomatik dolar. Ürün yoksa
 * bölüm hiç görünmez. Toptan fiyat yalnız giriş yapmış satıcıya gösterilir.
 */
export function Showcase({
  title,
  intro,
  id = "vitrin",
}: {
  title: string;
  intro: string;
  id?: string;
}) {
  const [d, setD] = useState<Data | null>(null);
  useEffect(() => {
    let off = false;
    fetch("/api/vitrin", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: Data | null) => {
        if (!off) setD(j);
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, []);
  if (!d || d.items.length === 0) return null;
  return (
    <section className="sec" id={id} aria-labelledby={`${id}-title`}>
      <div className="wrap">
        <div className="sec__head">
          <p className="eyebrow">Dropship kataloğu</p>
          <h2 id={`${id}-title`}>{title}</h2>
          <p className="sec__lead">
            {intro} Şu an {d.vendors} tedarikçiden {d.products} ürün yayında.
          </p>
        </div>
        <div className="showcase">
          {d.items.map((p) => (
            <article key={p.id} className="showcase__card">
              {p.hasImage ? (
                // eslint-disable-next-line @next/next/no-img-element -- yayındaki katalog görseli
                <img src={`/api/katalog-gorsel/${p.id}/0`} alt={p.title} loading="lazy" />
              ) : (
                <div className="showcase__noimg" aria-hidden />
              )}
              <small>{CATEGORY_LABEL[p.category as ProductCategory] ?? p.category}</small>
              <b>{p.title}</b>
              <span>Önerilen satış: {eur(p.rrpCents)}</span>
              {d.seller && p.wholesaleCents != null ? (
                <span className="showcase__ws">Toptan: {eur(p.wholesaleCents)}</span>
              ) : (
                <span className="showcase__lock">Toptan fiyat satıcı girişinde</span>
              )}
              {p.fromDe && <span className="showcase__tag">Almanya deposunda</span>}
              <span className="showcase__links">
                <Link
                  href={d.seller ? `/panel/katalog/${p.id}` : `/giris?next=/panel/katalog/${p.id}`}
                >
                  {d.seller ? "Mağazama ekle" : "Satıcı girişi"}
                </Link>
                {p.shopSlug && <Link href={`/shop/p/${p.shopSlug}`}>Shop&apos;ta gör</Link>}
              </span>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
