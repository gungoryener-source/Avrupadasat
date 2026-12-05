import path from "node:path";
import type { NextConfig } from "next";

/**
 * Güvenlik başlıkları. CSP istek başına nonce ile src/proxy.ts'de üretilir (src/csp.ts);
 * proxy'nin kapsamadığı yollar (API, statik dosyalar) için burada katı bir varsayılan CSP var.
 */
const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Kapsayıcı imajı için (Dockerfile NEXT_OUTPUT=standalone ile derler); yerel/Vercel derlemesi etkilenmez
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  // Belge yükleme sınırı 10 MB (sunucuda ayrıca doğrulanır)
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
  reactStrictMode: true,
  transpilePackages: [
    "@avrupadasat/core",
    "@avrupadasat/ui",
    "@avrupadasat/db",
    "@avrupadasat/outbox",
  ],
  serverExternalPackages: ["@node-rs/argon2", "pg", "@prisma/adapter-pg", "nodemailer"],
  outputFileTracingIncludes: {
    "/**": ["./assets/fonts/**"],
    // TARIC verisi yalnız tarife sorgusu işlevine eklenir (diğer işlevler şişmesin)
    "/api/tarife": ["./data/taric/**"],
    // Uygunluk raporu (GTİP → TARIC özeti) ve müşteri paneli ürün sayfası da aynı veriyi okur
    "/admin/**": ["./data/taric/**"],
    "/panel/**": ["./data/taric/**"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers:
          process.env.DEMO_ENVIRONMENT === "1"
            ? [...securityHeaders, { key: "X-Robots-Tag", value: "noindex, nofollow" }]
            : securityHeaders,
      },
      {
        source: "/(panel|admin|tedarikci-paneli)/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      // Token içeren sayfalar: Referer ile token sızmasın, önbelleğe alınmasın
      {
        source: "/(teklif|sifre|rapor|takip-iptal|tedarikci)/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
      {
        source: "/shop/(bestellung|zahlung-test|warenkorb|kasse)/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
