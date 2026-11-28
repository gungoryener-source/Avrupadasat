/**
 * Uygulama içi bağlantı kuralı: yalnız sitenin kendi adresi WebView'de açılır;
 * diğer web adresleri sistem tarayıcısına, tel:/mailto:/WhatsApp ilgili uygulamaya gider,
 * geri kalan şemalar (javascript:, file:, intent: vb.) engellenir.
 */
export type LinkAction = "inside" | "external" | "block";

const EXTERNAL_SCHEMES = new Set(["tel:", "mailto:", "sms:", "whatsapp:"]);

export function classifyUrl(url: string, siteUrl: string): LinkAction {
  let u: URL;
  let site: URL;
  try {
    u = new URL(url);
    site = new URL(siteUrl);
  } catch {
    return "block";
  }
  if (u.protocol === "about:" && url === "about:blank") return "inside";
  if (EXTERNAL_SCHEMES.has(u.protocol)) return "external";
  if (u.protocol !== "https:" && u.protocol !== "http:") return "block";
  if (u.host === site.host && u.protocol === site.protocol) return "inside";
  // Yerel geliştirme dışında düz http dış bağlantı da tarayıcıya gider
  return "external";
}

/** Bildirim veya derin bağlantıdan gelen yolu güvenli bir site adresine çevirir */
export function safePath(path: unknown, siteUrl: string): string | null {
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) return null;
  try {
    const u = new URL(path, siteUrl);
    return u.origin === new URL(siteUrl).origin ? u.toString() : null;
  } catch {
    return null;
  }
}
