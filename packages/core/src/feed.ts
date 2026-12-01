/**
 * Ürün katalog feed'i (CLAUDE.md § 3): Google Merchant Center ve Meta Commerce Manager'ın
 * kabul ettiği alanlar. Yalnız Almanca içeriği onaylanmış, fiyatı ve GTIN'i olan ürünler girer;
 * eksik olanlar nedeniyle listelenir (feed'e uydurma değer yazılmaz).
 */

export interface FeedSource {
  sku: string;
  name: string;
  ean: string | null;
  priceCents: number | null;
  available: number;
  titleDe: string | null;
  descriptionDe: string | null;
  bulletsDe: string | null;
  contentApproved: boolean;
}

export interface FeedItem {
  id: string;
  title: string;
  description: string;
  link: string;
  image_link?: string;
  availability: "in_stock" | "out_of_stock";
  price: string;
  brand: string;
  gtin: string;
  condition: "new";
}

export interface FeedOptions {
  brand: string;
  /** Ürün sayfası adresi şablonu; {sku} yer tutucusu zorunlu (ör. https://shop.de/p/{sku}) */
  linkTemplate: string;
  /** Herkese açık görsel adresi şablonu (isteğe bağlı) */
  imageTemplate?: string;
}

/** GTIN-8/12/13/14 kontrol hanesi doğrulaması */
export function validGtin(code: string): boolean {
  if (!/^(\d{8}|\d{12,14})$/.test(code)) return false;
  const digits = code.split("").map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

export function validTemplate(t: string): boolean {
  try {
    const u = new URL(t.replace("{sku}", "x"));
    return u.protocol === "https:" && t.includes("{sku}");
  } catch {
    return false;
  }
}

export function buildFeed(src: FeedSource[], o: FeedOptions) {
  const items: FeedItem[] = [];
  const skipped: { sku: string; missing: string[] }[] = [];
  for (const s of src) {
    const missing: string[] = [];
    if (!s.contentApproved || !s.titleDe) missing.push("onaylı Almanca başlık");
    if (!s.descriptionDe && !s.bulletsDe) missing.push("Almanca açıklama");
    if (!s.priceCents || s.priceCents <= 0) missing.push("satış fiyatı");
    if (!s.ean || !validGtin(s.ean)) missing.push("geçerli EAN/GTIN");
    if (missing.length) {
      skipped.push({ sku: s.sku, missing });
      continue;
    }
    const sku = encodeURIComponent(s.sku);
    const description = [s.descriptionDe, s.bulletsDe].filter(Boolean).join("\n").slice(0, 5000);
    items.push({
      id: s.sku,
      title: s.titleDe!.slice(0, 150),
      description,
      link: o.linkTemplate.replace("{sku}", sku),
      ...(o.imageTemplate ? { image_link: o.imageTemplate.replace("{sku}", sku) } : {}),
      availability: s.available > 0 ? "in_stock" : "out_of_stock",
      price: `${(s.priceCents! / 100).toFixed(2)} EUR`,
      brand: o.brand.slice(0, 70),
      gtin: s.ean!,
      condition: "new",
    });
  }
  return { items, skipped };
}

const FIELDS: (keyof FeedItem)[] = [
  "id",
  "title",
  "description",
  "link",
  "image_link",
  "availability",
  "price",
  "brand",
  "gtin",
  "condition",
];

/** Google Merchant / Meta: sekmeyle ayrılmış metin (sekme ve satır sonları boşluğa çevrilir) */
export function feedTsv(items: FeedItem[]): string {
  const clean = (v: string | undefined) => (v ?? "").replace(/[\t\r\n]+/g, " ").trim();
  return [FIELDS.join("\t"), ...items.map((i) => FIELDS.map((f) => clean(i[f])).join("\t"))].join(
    "\n",
  );
}

const x = (s: string) =>
  s.replace(
    /[<>&'"]/g,
    (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!,
  );

/** RSS 2.0 + Google ad alanı (g:) — Meta Commerce de bu biçimi okur */
export function feedXml(items: FeedItem[], channel: { title: string; link: string }): string {
  const it = items
    .map(
      (i) =>
        `<item>${FIELDS.filter((f) => i[f] !== undefined)
          .map((f) => `<g:${f}>${x(String(i[f]))}</g:${f}>`)
          .join("")}</item>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
<channel><title>${x(channel.title)}</title><link>${x(channel.link)}</link><description>Produktfeed</description>
${it}
</channel></rss>
`;
}
