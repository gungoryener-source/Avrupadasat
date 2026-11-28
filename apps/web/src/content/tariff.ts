/**
 * Tarife numarasıyla resmî kaynaklarda ithalat sorgusu (Türkiye → Almanya).
 * Bağlantı biçimleri 28.11.2026'da gerçek kullanım örnekleriyle doğrulandı:
 * - Access2Markets "My Trade Assistant" sonuç sayfası: results?product=<HS6>&origin=TR&destination=DE
 * - TARIC önlem sorgusu: dds2/taric/measures.jsp?Taric=<10 hane>&Area=TR
 * Sitedeki sorgu sonuçları yerel TARIC verisinden gelir (server/taric.ts); bu bağlantılar tam ayrıntı içindir.
 */

export const A2M_HOME = "https://trade.ec.europa.eu/access-to-markets/en/home";
export const TARIC_HOME =
  "https://ec.europa.eu/taxation_customs/dds2/taric/taric_consultation.jsp?Lang=en";

/** YYYYMMDD (TARIC sorgu tarihi) */
export function taricDate(d: Date): string {
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

export function a2mUrl(hs6: string, origin = "TR", destination = "DE"): string {
  const q = new URLSearchParams({ product: hs6, origin, destination });
  return `https://trade.ec.europa.eu/access-to-markets/en/results?${q}`;
}

export function taricUrl(taric10: string, area = "TR", date = new Date()): string {
  const q = new URLSearchParams({
    Lang: "en",
    Taric: taric10,
    Area: area,
    Domain: "TARIC",
    SimDate: taricDate(date),
    Expand: "true",
    Offset: "0",
  });
  return `https://ec.europa.eu/taxation_customs/dds2/taric/measures.jsp?${q}`;
}
