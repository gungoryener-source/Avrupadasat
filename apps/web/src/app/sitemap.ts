import { siteUrl } from "@avrupadasat/core/site-url";
import { storeEnabled } from "@avrupadasat/core/shop";
import type { MetadataRoute } from "next";
import { guides } from "@/content/guides";
import { legal } from "@/content/legal";
import { caseStudies } from "@/content/trust";
import { services } from "@/content/services";

const site = siteUrl();

async function shopUrls(): Promise<string[]> {
  if (!storeEnabled()) return [];
  try {
    const { shopProducts } = await import("@/server/shop");
    const rows = await shopProducts();
    return [
      "/shop",
      ...rows.map((r) => `/shop/p/${r.slug}`),
      "/shop/agb",
      "/shop/widerruf",
      "/shop/versand",
    ];
  } catch {
    return [];
  }
}

/** Mağaza açıkken /shop ve mağazadaki ürünler de eklenir (veritabanı erişilemezse atlanır) */
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const u = (
    path: string,
    priority: number,
    lastModified?: string,
  ): MetadataRoute.Sitemap[number] => ({
    url: `${site}${path}`,
    priority,
    changeFrequency: "monthly",
    ...(lastModified ? { lastModified } : {}),
  });
  return [
    u("/", 1),
    u("/ucretsiz-uygunluk-raporu", 0.9),
    u("/fiyatlar", 0.9),
    u("/dropshipping", 0.8),
    u("/tedarikci-ol", 0.6),
    u("/urunum-avrupaya-uygun-mu", 0.8),
    u("/almanya-ithalat-maliyeti-hesaplama", 0.8),
    ...services.map((s) => u(`/${s.slug}`, 0.8, s.updated)),
    u("/rehber", 0.6),
    ...guides.map((g) => u(`/rehber/${g.slug}`, 0.6, g.updated)),
    u("/sss", 0.6),
    u("/iletisim", 0.5),
    u("/gorusme-planla", 0.5),
    ...(caseStudies.length ? [u("/basari-hikayeleri", 0.5)] : []),
    ...legal.map((l) => u(`/${l.slug}`, 0.2, l.updated)),
    ...(await shopUrls()).map((p) => u(p, 0.5)),
  ];
}
