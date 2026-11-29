import { brand } from "@avrupadasat/core/brand.config";
import { ogImage } from "@/lib/og-image";

/** Sitenin genel OG görseli (sabit adres; derlemede bir kez üretilir) */
export const dynamic = "force-static";

export function GET() {
  return ogImage({ title: brand.heroTitle, subtitle: brand.tagline });
}
