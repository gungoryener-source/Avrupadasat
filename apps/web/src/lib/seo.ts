import type { Metadata } from "next";
import { brand } from "@avrupadasat/core/brand.config";

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_ALT = `${brand.name} — ${brand.tagline}`;
const DEFAULT_OG_IMAGE = { url: "/og-image.png", ...OG_SIZE, alt: OG_ALT };

/**
 * Sayfa bazlı canonical + Open Graph (og:url dahil). Yollar köke göre yazılır;
 * mutlak adresi kök düzendeki `metadataBase` (SITE_URL) üretir.
 * Not: Next.js `openGraph` nesnesini birleştirmez, değiştirir — bu yüzden siteName/locale her sayfada tekrar verilir.
 * og:image: varsayılan genel görsel (/og-image.png); hizmet/hukuki ve rehber sayfaları kendi
 * görselini verir (/og/sayfa/<slug>, /og/rehber/<slug>). Not: config'teki görsel, opengraph-image
 * dosya kuralını ezdiği için dosya kuralı kullanılmıyor.
 */
export function pageSeo(
  path: string,
  o: {
    title?: string;
    description?: string;
    type?: "website" | "article";
    /** Sayfaya özel OG görseli yolu (yoksa genel görsel) */
    image?: string;
  } = {},
): Pick<Metadata, "alternates" | "openGraph"> {
  return {
    alternates: { canonical: path },
    openGraph: {
      url: path,
      siteName: brand.name,
      locale: "tr_TR",
      type: o.type ?? "website",
      images: [o.image ? { ...DEFAULT_OG_IMAGE, url: o.image } : DEFAULT_OG_IMAGE],
      ...(o.title ? { title: o.title } : {}),
      ...(o.description ? { description: o.description } : {}),
    },
  };
}

/** Statik sayfa metadata'sı: title + description + canonical + Open Graph (aynı başlık ve açıklama) */
export function pageMeta(
  path: string,
  m: { title: string | { absolute: string }; description: string; type?: "website" | "article" },
): Metadata {
  const ogTitle = typeof m.title === "string" ? `${m.title} | ${brand.name}` : m.title.absolute;
  return {
    title: m.title,
    description: m.description,
    ...pageSeo(path, { title: ogTitle, description: m.description, type: m.type }),
  };
}
