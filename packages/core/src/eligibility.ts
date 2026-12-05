/**
 * Ücretsiz Avrupa Uygunluk Raporu — hesap ve içerik şeması (tek kaynak).
 * Rapor ön bilgilendirmedir; hukuki/vergisel karar değildir. Tutarlar "tahmini" gösterilir.
 *
 * TODO(verify): gümrük müşaviri — ithalat KDV'si (EUSt) matrahı, TR menşeli sanayi ürünlerinde
 * gümrük birliği / A.TR ile vergi oranı; tarım ve işlenmiş tarım ürünlerinde farklı oranlar.
 * TODO(verify): avukat — rapordaki sorumluluk reddi metni (REPORT_DISCLAIMER).
 */
import { z } from "zod";
import {
  importSteps,
  normalizeGtip,
  productInfo,
  research,
  tariffSnapshot,
  type ImportStep,
} from "./import-check";
import {
  marketplaceFit,
  offerInput,
  scenarioCosts,
  timeline,
  type MarketplaceFit,
  type ScenarioCost,
  type TimelineStep,
} from "./offer";
import { estimateMonthly, packages, type Estimate, type PackageCode } from "./pricing";

/** Almanya ithalat KDV'si (Einfuhrumsatzsteuer) genel oranı (%). İndirimli oran (%7) ürüne bağlı. */
export const IMPORT_VAT_PCT = 19;
export const IMPORT_VAT_REDUCED_PCT = 7;

export const REPORT_VALID_DAYS = 30;

export const REPORT_DISCLAIMER =
  "Bu rapor, verdiğiniz bilgilere dayanan ön değerlendirmedir; hukuki, vergisel veya gümrük danışmanlığı değildir. Tutarlar tahminidir ve ürünün gümrük tarife pozisyonuna, menşeine ve sevkiyat koşullarına göre değişir. Kesin değerlendirme lisanslı iş ortaklarımız (avukat, Steuerberater, gümrük müşaviri) tarafından yapılır.";

export const reportAnswers = z.object({
  category: z.enum([
    "tekstil",
    "mobilya",
    "gida",
    "kozmetik",
    "ev-mutfak",
    "elektronik",
    "oyuncak",
    "diger",
  ]),
  electric: z.boolean(),
  battery: z.boolean(),
  foodContact: z.boolean(),
  buyers: z.enum(["B2C", "B2B", "both"]),
  stockInGermany: z.boolean(),
});
export type ReportAnswers = z.infer<typeof reportAnswers>;

/** Gümrük tahmini girdileri: ekip TARIC'ten oranı ve müşteriden mal değerini girer */
export const customsInput = z.object({
  /** Örnek sevkiyatın mal değeri (cent) */
  goodsValueCents: z.number().int().min(0).max(1_000_000_000),
  /** AB sınırına kadar navlun + sigorta (cent) — gümrük kıymetine eklenir */
  freightCents: z.number().int().min(0).max(100_000_000),
  /** TARIC'ten gümrük vergisi oranı (%); bilinmiyorsa null → tutar hesaplanmaz */
  dutyRatePct: z.number().min(0).max(100).nullable(),
  /** İndirimli ithalat KDV'si (%7) uygulanır mı (ör. bazı gıdalar) — TODO(verify) */
  reducedVat: z.boolean().default(false),
});
export type CustomsInput = z.infer<typeof customsInput>;

export interface CustomsEstimate {
  customsValueCents: number;
  dutyCents: number | null;
  importVatCents: number | null;
  importVatPct: number;
}

/**
 * Basitleştirilmiş tahmin: gümrük kıymeti = mal + navlun/sigorta; vergi = kıymet × oran;
 * ithalat KDV'si matrahı = kıymet + gümrük vergisi. Oran yoksa vergi ve KDV hesaplanmaz.
 * İthalat KDV'si, Alman KDV kaydı olan ithalatçı için genellikle indirilebilir (Vorsteuer).
 */
export function estimateCustoms(c: CustomsInput): CustomsEstimate {
  const value = c.goodsValueCents + c.freightCents;
  const vatPct = c.reducedVat ? IMPORT_VAT_REDUCED_PCT : IMPORT_VAT_PCT;
  if (c.dutyRatePct === null)
    return {
      customsValueCents: value,
      dutyCents: null,
      importVatCents: null,
      importVatPct: vatPct,
    };
  const duty = Math.round((value * c.dutyRatePct) / 100);
  return {
    customsValueCents: value,
    dutyCents: duty,
    importVatCents: Math.round(((value + duty) * vatPct) / 100),
    importVatPct: vatPct,
  };
}

export const costInput = z.object({
  pallets: z.number().int().min(0).max(10_000),
  ordersPerMonth: z.number().int().min(0).max(1_000_000),
  skus: z.number().int().min(0).max(100_000),
  marketplace: z.boolean(),
  customerService: z.boolean(),
  accounting: z.boolean(),
});
export type CostInput = z.infer<typeof costInput>;

export const CHANNELS = {
  amazon: "Amazon.de",
  ebay: "eBay.de",
  webshop: "Almanca web mağaza (Shopify)",
  b2b: "B2B / toptan satış",
} as const;
export type ChannelCode = keyof typeof CHANNELS;

/**
 * Kanal önerisi (ön değerlendirme): tüketiciye satışta pazaryerleri, B2B'de doğrudan satış.
 * Müşterinin hedef kanalları önce gelir; öneri gerekçesiyle döner.
 */
export function suggestChannels(
  a: ReportAnswers,
  wanted: readonly string[] = [],
): { code: ChannelCode; reason: string }[] {
  const out = new Map<ChannelCode, string>();
  for (const w of wanted)
    if (w in CHANNELS) out.set(w as ChannelCode, "Hedef kanallarınız arasında");
  if (a.buyers !== "B2B") {
    if (!out.has("amazon"))
      out.set(
        "amazon",
        "Almanya'da tüketici e-ticaretinin en büyük kanalı; Prime için depodan gönderim",
      );
    if (!out.has("webshop"))
      out.set("webshop", "Marka bilinirliği ve komisyonsuz satış için kendi Almanca mağazanız");
  }
  if (a.buyers !== "B2C" && !out.has("b2b"))
    out.set("b2b", "Kurumsal alıcılar için fatura ile toptan satış");
  return [...out.entries()].map(([code, reason]) => ({ code, reason }));
}

export const COMPANY_MODELS = {
  UG: "Alman UG (haftungsbeschränkt)",
  GMBH: "Alman GmbH",
  NONE: "Türk firmasıyla satış (Alman şirketi kurmadan)",
} as const;
export type CompanyModel = keyof typeof COMPANY_MODELS;

/** Paket önerisi: pazaryeri satışı → Pazara Giriş, yalnız depo/operasyon → Operasyon */
export function suggestPackage(cost: CostInput): PackageCode {
  return cost.marketplace ? "PAZARA_GIRIS" : "OPERASYON";
}

export const checkItem = z.object({
  id: z.string().max(40),
  title: z.string().max(200),
  why: z.string().max(1000),
  level: z.enum(["gerekli", "muhtemel", "kontrol"]),
});
export type ReportCheckItem = z.infer<typeof checkItem>;

/** Raporun saklanan içeriği (EligibilityReport.content) */
export const reportContent = z.object({
  answers: reportAnswers,
  checklist: z.array(checkItem).max(60),
  customs: customsInput,
  companyModel: z.enum(["UG", "GMBH", "NONE"]),
  companyReason: z.string().max(1000),
  channels: z
    .array(
      z.object({ code: z.enum(["amazon", "ebay", "webshop", "b2b"]), reason: z.string().max(300) }),
    )
    .max(4),
  cost: costInput,
  summary: z.string().max(4000),
  /** Ürün ve GTİP (isteğe bağlı; eski raporlarda yok) */
  product: productInfo.optional(),
  /** GTİP'e göre yerel TARIC verisinden alınan anlık görüntü */
  tariff: tariffSnapshot.nullable().optional(),
  /** Yapay zekâ araştırması (ekip onaylı maddeler müşteriye görünür) */
  research: research.nullable().optional(),
  /** Teklif senaryoları girdileri (isteğe bağlı; yoksa senaryo bölümü gösterilmez) */
  offer: offerInput.nullable().optional(),
});
export type ReportContent = z.infer<typeof reportContent>;

export interface ReportView {
  content: ReportContent;
  customs: CustomsEstimate;
  monthly: Estimate;
  packageCode: PackageCode;
  packageName: string;
  /** Almanya ithalat adımları (GTİP'e göre) */
  steps: ImportStep[];
  /** Müşteriye gösterilecek araştırma maddeleri (ekip onaylı) */
  findings: NonNullable<ReportContent["research"]>["items"];
  /** Senaryolar, pazaryeri uygunluğu ve zaman çizelgesi (offer girildiyse) */
  offer: {
    scenarios: ScenarioCost[];
    marketplaces: MarketplaceFit[];
    timeline: TimelineStep[];
  } | null;
}

/** Saklanan içerikten gösterim için hesaplanan değerler (PDF, sayfa ve e-posta aynı kaynaktan) */
export function viewReport(content: ReportContent): ReportView {
  const pkg = suggestPackage(content.cost);
  return {
    content,
    customs: estimateCustoms(content.customs),
    monthly: estimateMonthly(content.cost),
    packageCode: pkg,
    packageName: packages[pkg].name,
    steps: importSteps(normalizeGtip(content.product?.gtip ?? ""), {
      stockInGermany: content.answers.stockInGermany,
    }),
    findings: (content.research?.items ?? []).filter((i) => i.include),
    offer: content.offer
      ? {
          scenarios: scenarioCosts(
            content.offer,
            content.cost,
            content.customs.goodsValueCents > 0
              ? estimateCustoms(content.customs).dutyCents
              : undefined,
          ),
          marketplaces: marketplaceFit(
            content.offer,
            content.checklist.map((i) => i.id),
            content.cost.ordersPerMonth,
          ),
          timeline: timeline(content.offer.recommended, content.cost.marketplace),
        }
      : null,
  };
}
