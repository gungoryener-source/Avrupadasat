/**
 * Sitenin kök adresi — tek kaynak. Sıra: SITE_URL → NEXT_PUBLIC_SITE_URL (eski ad) →
 * Vercel production alan adı → yerel geliştirme. Sonda "/" olmaz.
 * canonical, sitemap, robots, OG, e-posta bağlantıları ve worker bunu kullanır.
 */
export function siteUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw =
    env.SITE_URL ||
    env.NEXT_PUBLIC_SITE_URL ||
    (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : "") ||
    "http://localhost:3000";
  return raw.trim().replace(/\/+$/, "");
}
