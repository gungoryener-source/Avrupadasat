/**
 * Sipariş operasyonu kuralları (tek kaynak): taşıyıcı seçimi, günlük kesim saati, sipariş kârı.
 * Tutarlar cent, ağırlıklar gram. Fiyat/oranlar örnek değerdir: TODO(verify) sözleşmeye göre.
 */

export const CARRIERS = ["DHL", "DPD", "GLS", "Hermes"] as const;
export type Carrier = (typeof CARRIERS)[number];

export function isCarrier(v: string): v is Carrier {
  return (CARRIERS as readonly string[]).includes(v);
}

/** AB ülkeleri (ISO-3166 alfa-2); DE hariç diğerleri "AB içi" sayılır */
export const EU_COUNTRIES = [
  "AT",
  "BE",
  "BG",
  "CY",
  "CZ",
  "DE",
  "DK",
  "EE",
  "ES",
  "FI",
  "FR",
  "GR",
  "HR",
  "HU",
  "IE",
  "IT",
  "LT",
  "LU",
  "LV",
  "MT",
  "NL",
  "PL",
  "PT",
  "RO",
  "SE",
  "SI",
  "SK",
] as const;

export type CarrierRule = {
  /** Kural adı (ekranda neden bu taşıyıcının seçildiği gösterilir) */
  label: string;
  carrier: Carrier;
  /** "DE": yalnız Almanya; "EU": DE dışı AB; "*": hepsi */
  zone: "DE" | "EU" | "*";
  /** Paket (koli başına değil, siparişin toplam brüt ağırlığı) üst sınırı, gram */
  maxWeightG: number;
  /** Tahmini kargo maliyeti (sipariş kârı için), cent. TODO(verify): taşıyıcı sözleşmesi */
  costCents: number;
};

/**
 * Kurallar sırayla denenir; ilk uyan seçilir. Hafif paketler Almanya'da Hermes, ağırlar DHL;
 * AB içi DPD. 31,5 kg üstü paket taşıyıcısıyla gönderilmez (palet/sevkiyat ayrı planlanır).
 * TODO(verify): taşıyıcı sözleşmeleri imzalanınca sınırlar ve fiyatlar güncellenecek.
 */
export const CARRIER_RULES: readonly CarrierRule[] = [
  {
    label: "Almanya, 1 kg'a kadar",
    carrier: "Hermes",
    zone: "DE",
    maxWeightG: 1_000,
    costCents: 450,
  },
  {
    label: "Almanya, 31,5 kg'a kadar",
    carrier: "DHL",
    zone: "DE",
    maxWeightG: 31_500,
    costCents: 590,
  },
  {
    label: "AB içi, 31,5 kg'a kadar",
    carrier: "DPD",
    zone: "EU",
    maxWeightG: 31_500,
    costCents: 1_290,
  },
];

export const PARCEL_MAX_G = 31_500;

export type CarrierChoice =
  { ok: true; carrier: Carrier; rule: string; costCents: number } | { ok: false; reason: string };

export function chooseCarrier(country: string, weightG: number): CarrierChoice {
  const c = country.trim().toUpperCase();
  const zone = c === "DE" ? "DE" : (EU_COUNTRIES as readonly string[]).includes(c) ? "EU" : null;
  if (!zone) return { ok: false, reason: `${c}: AB dışı gönderim için gümrük belgesi gerekir` };
  if (weightG > PARCEL_MAX_G)
    return {
      ok: false,
      reason: `Ağırlık ${(weightG / 1000).toFixed(1)} kg: paket sınırı aşılıyor`,
    };
  const r = CARRIER_RULES.find(
    (x) => (x.zone === zone || x.zone === "*") && weightG <= x.maxWeightG,
  );
  return r
    ? { ok: true, carrier: r.carrier, rule: r.label, costCents: r.costCents }
    : { ok: false, reason: "Uygun taşıyıcı kuralı yok" };
}

/* ───────────── Günlük kesim saati (Europe/Berlin) ───────────── */

export const CUTOFF_TZ = "Europe/Berlin";
/** Bu saate kadar hazır olan siparişler aynı gün kargoya verilir (iş günleri) */
export const CUTOFF_HOUR = 14;

/** Bir anın Berlin yerel tarih/saat bileşenleri */
function berlinParts(d: Date) {
  const f = new Intl.DateTimeFormat("en-GB", {
    timeZone: CUTOFF_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return {
    y: +p.year!,
    m: +p.month!,
    d: +p.day!,
    h: +p.hour!,
    min: +p.minute!,
    s: +p.second!,
    weekend: p.weekday === "Sat" || p.weekday === "Sun",
  };
}

/** Berlin yerel saati (y-m-d h:00) olan UTC an (yaz/kış saati dahil) */
function berlinAt(y: number, m: number, d: number, h: number): Date {
  // Önce UTC varsay, sonra Berlin farkı kadar düzelt (iki tur DST geçişini de karşılar)
  let t = Date.UTC(y, m - 1, d, h);
  for (let i = 0; i < 2; i++) {
    const p = berlinParts(new Date(t));
    const shown = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
    t += Date.UTC(y, m - 1, d, h) - shown;
  }
  return new Date(t);
}

function addDays(y: number, m: number, d: number, n: number) {
  const x = new Date(Date.UTC(y, m - 1, d + n));
  return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate() };
}

/**
 * Sıradaki kesim anı. Hafta sonu ve kesimden sonra bir sonraki iş gününün 14:00'ü.
 * TODO(verify): resmî tatiller (eyalete göre) henüz hesaba katılmıyor.
 */
export function nextCutoff(now = new Date()): Date {
  const p = berlinParts(now);
  let day = { y: p.y, m: p.m, d: p.d };
  let first = true;
  for (let i = 0; i < 8; i++) {
    const at = berlinAt(day.y, day.m, day.d, CUTOFF_HOUR);
    const weekend = berlinParts(at).weekend;
    if (!weekend && (!first || at.getTime() > now.getTime())) return at;
    first = false;
    day = addDays(day.y, day.m, day.d, 1);
  }
  return berlinAt(day.y, day.m, day.d, CUTOFF_HOUR);
}

/** Bir önceki (geçmiş) kesim anı */
export function previousCutoff(now = new Date()): Date {
  const p = berlinParts(now);
  let day = { y: p.y, m: p.m, d: p.d };
  for (let i = 0; i < 8; i++) {
    const at = berlinAt(day.y, day.m, day.d, CUTOFF_HOUR);
    if (!berlinParts(at).weekend && at.getTime() <= now.getTime()) return at;
    day = addDays(day.y, day.m, day.d, -1);
  }
  return berlinAt(day.y, day.m, day.d, CUTOFF_HOUR);
}

/**
 * Gecikme: sipariş son kesimden önce geldiyse ve hâlâ kargolanmadıysa geç kalmıştır
 * (o kesimde gönderilmesi gerekiyordu).
 */
export function isLate(orderedAt: Date, now = new Date()): boolean {
  return orderedAt.getTime() < previousCutoff(now).getTime();
}

/** "2 sa 05 dk" */
export function formatDuration(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60_000));
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  if (d >= 1) return `${d} g ${h % 24} sa`;
  return h ? `${h} sa ${String(m % 60).padStart(2, "0")} dk` : `${m} dk`;
}

/* ───────────── Sipariş kârı ───────────── */

/**
 * Varsayılan pazaryeri komisyonları (baz puan, 1500 = %15). Firma kendi oranını girer.
 * TODO(verify): Amazon.de ve eBay.de oranları kategoriye göre değişir; burada yalnız başlangıç.
 */
export const DEFAULT_COMMISSION_BPS = {
  AMAZON: 1500,
  EBAY: 1100,
  WEBSHOP: 0,
  MANUAL: 0,
} as const;

export type ChannelKey = keyof typeof DEFAULT_COMMISSION_BPS;

export type ProfitInput = {
  /** Satış tutarı (KDV dahil, pazaryerinin bildirdiği), cent */
  revenueCents: number;
  commissionBps: number;
  /** Satılan ürünlerin toplam maliyeti, cent (ürün kartında maliyet yoksa null) */
  productCostCents: number | null;
  fulfillmentCents: number;
  shippingCents: number;
};

export type Profit = {
  revenueCents: number;
  commissionCents: number;
  productCostCents: number | null;
  fulfillmentCents: number;
  shippingCents: number;
  /** Ürün maliyeti eksikse null (eksik veriyle kâr gösterilmez) */
  netCents: number | null;
};

/**
 * Net kâr = satış − komisyon − ürün maliyeti − depo hizmeti − kargo.
 * KDV ayrıştırılmaz (brüt yaklaşım); muhasebe sonucu değildir.
 */
export function orderProfit(i: ProfitInput): Profit {
  const commissionCents = Math.round((i.revenueCents * i.commissionBps) / 10_000);
  const netCents =
    i.productCostCents == null
      ? null
      : i.revenueCents -
        commissionCents -
        i.productCostCents -
        i.fulfillmentCents -
        i.shippingCents;
  return {
    revenueCents: i.revenueCents,
    commissionCents,
    productCostCents: i.productCostCents,
    fulfillmentCents: i.fulfillmentCents,
    shippingCents: i.shippingCents,
    netCents,
  };
}

/** "%15,5" → 1550 bps; geçersiz → undefined */
export function parsePercentBps(raw: string): number | undefined {
  const s = raw.trim().replace("%", "").replace(",", ".");
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(s)) return undefined;
  const bps = Math.round(Number(s) * 100);
  return bps <= 5000 ? bps : undefined;
}

export function formatBps(bps: number): string {
  return `%${(bps / 100).toLocaleString("tr-TR", { maximumFractionDigits: 2 })}`;
}

/** Kesimin ekrandaki adı: "bugün" veya Berlin'e göre gün adı (ör. "pazartesi") */
export function cutoffDayLabel(cutoff: Date, now = new Date()): string {
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: CUTOFF_TZ });
  if (day(cutoff) === day(now)) return "bugün";
  return cutoff.toLocaleDateString("tr-TR", { weekday: "long", timeZone: CUTOFF_TZ });
}

/** Kuyruk ekranı için anlık kesim özeti (render içinde saat okumamak için tek çağrı) */
export function cutoffSummary(now = new Date()) {
  const at = nextCutoff(now);
  return {
    at,
    label: cutoffDayLabel(at, now),
    left: formatDuration(at.getTime() - now.getTime()),
    now,
  };
}

export const CHANNEL_KEYS = Object.keys(DEFAULT_COMMISSION_BPS) as ChannelKey[];
