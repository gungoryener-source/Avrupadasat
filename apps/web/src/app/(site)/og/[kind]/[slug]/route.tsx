import { guideBySlug, guides } from "@/content/guides";
import { legal, legalBySlug } from "@/content/legal";
import { serviceBySlug, services } from "@/content/services";
import { ogImage } from "@/lib/og-image";

/** Sayfaya özel OG görselleri: /og/sayfa/<slug> (hizmet, hukuki) ve /og/rehber/<slug> — derlemede üretilir */
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return [
    ...[...services, ...legal].map((p) => ({ kind: "sayfa", slug: p.slug })),
    ...guides.map((g) => ({ kind: "rehber", slug: g.slug })),
  ];
}

export async function GET(
  _: Request,
  { params }: { params: Promise<{ kind: string; slug: string }> },
) {
  const { kind, slug } = await params;
  if (kind === "rehber") {
    const g = guideBySlug.get(slug);
    if (!g) return new Response("Bulunamadı", { status: 404 });
    return ogImage({ title: g.title, kicker: "Rehber", subtitle: g.description });
  }
  const p = serviceBySlug.get(slug) ?? legalBySlug.get(slug);
  if (!p) return new Response("Bulunamadı", { status: 404 });
  return ogImage({ title: p.h1, kicker: p.kicker, subtitle: p.description });
}
