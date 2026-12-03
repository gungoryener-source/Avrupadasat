import { isDemo } from "@avrupadasat/core/demo";
import { siteUrl } from "@avrupadasat/core/site-url";
import type { MetadataRoute } from "next";

const site = siteUrl();

export default function robots(): MetadataRoute.Robots {
  // Demo ve önizleme ortamları arama motorlarına kapalı
  if (isDemo() || process.env.VERCEL_ENV === "preview")
    return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/panel",
          "/admin",
          "/api",
          "/teklif",
          "/rapor",
          "/takip-iptal",
          "/tedarikci/",
          "/tedarikci-paneli",
          "/shop/bestellung",
          "/shop/zahlung-test",
          "/shop/warenkorb",
          "/shop/kasse",
          "/sifre",
          "/giris",
          "/lp",
        ],
      },
    ],
    sitemap: `${site}/sitemap.xml`,
  };
}
