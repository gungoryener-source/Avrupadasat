/**
 * Pazara giriş raporunun teklif bölümü: senaryolar (yalnız vergi numarası / UG / GmbH), ilk yıl
 * toplam maliyet, pazaryeri uygunluğu ve birim kâr, zaman çizelgesi. Saf fonksiyonlar.
 *
 * Rakamların tek kaynağı pricing.ts'tir. Fiyatı belirlenmemiş kalem (null) toplamlara katılmaz,
 * "teklifte belirlenir" diye gösterilir — tahmin uydurulmaz.
 * Hukuki/vergisel değerlendirme değildir; senaryo metinleri genel bilgidir (TODO(verify): Steuerberater).
 */
import { z } from "zod";
import { CHANNEL_FEE_PCT, unitProfit } from "./catalog";
import {
  estimateFormation,
  estimateMonthly,
  freightDefaults,
  pickPackRate,
  vatRegistrationService,
  type EstimateInput,
} from "./pricing";

export const SCENARIOS = {
  VAT_ONLY: "Türk firmanızla satış + Alman vergi numarası",
  UG: "Alman UG (haftungsbeschränkt) kurulumu",
  GMBH: "Alman GmbH kurulumu",
} as const;
export type ScenarioCode = keyof typeof SCENARIOS;

/** Senaryoların genel artı/eksileri (bilgilendirme; kesin karar Steuerberater ile) */
export const SCENARIO_NOTES: Record<ScenarioCode, { pros: string[]; cons: string[] }> = {
  VAT_ONLY: {
    pros: [
      "Şirket kurmadan en hızlı başlangıç",
      "Kuruluş masrafı ve sermaye yok",
      "Türk firmanız satıcı olarak kalır",
    ],
    cons: [
      "Almanya'da KDV beyannameleri ve muhasebe gerekir",
      "Bazı kurumsal alıcılar ve bankalar Alman şirketini tercih edebilir",
      "Mali temsilci gerekip gerekmediği Steuerberater ile netleşir",
    ],
  },
  UG: {
    pros: [
      "Sınırlı sorumlu Alman şirketi; düşük başlangıç sermayesi",
      "Alman alıcı ve pazaryerleri için yerel muhatap",
      "İleride GmbH'ye dönüştürülebilir",
    ],
    cons: [
      "Noter, ticaret sicili ve vekâletname/apostil süreci",
      "Yıllık kârın bir kısmı yedek akçe olarak ayrılır",
      "Yıllık bilanço ve şirket muhasebesi",
    ],
  },
  GMBH: {
    pros: [
      "En yaygın ve güven veren şirket türü",
      "Banka, büyük alıcı ve tedarikçilerle daha kolay ilişki",
      "Sınırlı sorumluluk",
    ],
    cons: [
      "25.000 € sermaye (kuruluşta en az 12.500 € yatırılır)",
      "Noter, ticaret sicili ve vekâletname/apostil süreci",
      "Yıllık bilanço ve şirket muhasebesi",
    ],
  },
};

/** Teklif girdileri (rapor içeriğinde isteğe bağlı saklanır) */
export const offerInput = z.object({
  recommended: z.enum(["VAT_ONLY", "UG", "GMBH"]),
  /** Yılda kaç sevkiyat (TR → DE depo) */
  shipmentsPerYear: z.number().int().min(0).max(365).default(4),
  /** Sevkiyat başına palet */
  palletsPerShipment: z.number().int().min(0).max(100).default(5),
  /** Nakliyeciden alınan palet fiyatı (cent); null → fiyat listesi varsayılanı, o da yoksa hesaplanmaz */
  freightPerPalletCents: z.number().int().min(0).max(10_000_000).nullable().default(null),
  /** Gümrük müşaviri ücreti, sevkiyat başına (cent) */
  brokerPerShipmentCents: z.number().int().min(0).max(10_000_000).nullable().default(null),
  /** Taşıma süresi (ekipçe yazılır, ör. "5–7 iş günü") */
  transitNote: z.string().trim().max(100).default(""),
  /** Birim ekonomi: Almanya'da KDV dahil satış fiyatı ve birim maliyet (cent); 0 → gösterilmez */
  sellGrossCents: z.number().int().min(0).max(100_000_000).default(0),
  unitCostCents: z.number().int().min(0).max(100_000_000).default(0),
  /** Alıcıya gönderim maliyeti (net, cent) */
  shipToBuyerCents: z.number().int().min(0).max(1_000_000).default(0),
});
export type OfferInput = z.infer<typeof offerInput>;

export interface Range {
  minCents: number;
  maxCents: number;
}

export interface ScenarioCost {
  code: ScenarioCode;
  name: string;
  /** Hizmet ücreti; fiyatı belirlenmemişse null */
  serviceCents: number | null;
  /** Noter, sicil, Türkiye tarafı (tahmini aralık); vergi numarası senaryosunda 0 */
  thirdParty: Range;
  capitalNote: string | null;
  monthlyCents: number;
  /** Yıllık taşıma + gümrük müşaviri + gümrük vergisi (bilinen kalemler) */
  logisticsYearCents: number;
  /** Hesaba katılamayan kalemler (fiyatı yok) */
  missing: string[];
  firstYear: Range;
}

export function freightOf(o: OfferInput) {
  const perPallet = o.freightPerPalletCents ?? freightDefaults.perPalletCents;
  const broker = o.brokerPerShipmentCents ?? freightDefaults.brokerPerShipmentCents;
  return {
    perPalletCents: perPallet,
    brokerPerShipmentCents: broker,
    perShipmentCents: perPallet === null ? null : perPallet * o.palletsPerShipment + (broker ?? 0),
  };
}

/**
 * Senaryo maliyetleri. Aylık hizmet bedeli (depo, paket, ek hizmetler) üç senaryoda aynıdır;
 * fark kuruluş/vergi kaydı ve sermayededir. Gümrük vergisi "örnek sevkiyat" tahmininden yıllığa çevrilir.
 * İthalat KDV'si toplamlara katılmaz (KDV kaydı olan ithalatçı genellikle indirir).
 */
export function scenarioCosts(
  o: OfferInput,
  cost: EstimateInput,
  /** Örnek sevkiyattaki gümrük vergisi: mal değeri girilmediyse undefined, oran yoksa null */
  dutyPerShipmentCents: number | null | undefined,
): ScenarioCost[] {
  const monthly = estimateMonthly(cost).total;
  const pkg = cost.marketplace ? "PAZARA_GIRIS" : "OPERASYON";
  const f = freightOf(o);
  const missing: string[] = [];
  let logistics = 0;
  if (o.shipmentsPerYear > 0) {
    if (f.perShipmentCents === null) missing.push("Taşıma (nakliyeci fiyatı bekleniyor)");
    else logistics += f.perShipmentCents * o.shipmentsPerYear;
    if (f.brokerPerShipmentCents === null) missing.push("Gümrük müşaviri ücreti");
    if (dutyPerShipmentCents === null) missing.push("Gümrük vergisi (oran bekleniyor)");
    if (dutyPerShipmentCents) logistics += dutyPerShipmentCents * o.shipmentsPerYear;
  }
  return (Object.keys(SCENARIOS) as ScenarioCode[]).map((code) => {
    const m = [...missing];
    let service: number | null;
    let third: Range = { minCents: 0, maxCents: 0 };
    let capitalNote: string | null = null;
    if (code === "VAT_ONLY") {
      service = vatRegistrationService.oneTimeCents;
      if (service === null) m.push("Vergi kaydı hizmet ücreti (teklifte belirlenir)");
    } else {
      const e = estimateFormation(code, pkg);
      service = e.serviceCents;
      third = { minCents: e.thirdPartyMinCents, maxCents: e.thirdPartyMaxCents };
      capitalNote = e.capitalNote;
    }
    const base = (service ?? 0) + monthly * 12 + logistics;
    return {
      code,
      name: SCENARIOS[code],
      serviceCents: service,
      thirdParty: third,
      capitalNote,
      monthlyCents: monthly,
      logisticsYearCents: logistics,
      missing: m,
      firstYear: { minCents: base + third.minCents, maxCents: base + third.maxCents },
    };
  });
}

/** Pazaryerinin satıcıdan istediği kayıtlar: kontrol listesindeki kimliklerden */
const MARKETPLACE_REQ: Record<string, string> = {
  lucid: "LUCID ambalaj kayıt numarası",
  weee: "WEEE (stiftung ear) kayıt numarası",
  batt: "Pil kayıt numarası",
  gpsr: "Üretici ve AB sorumlu kişi bilgisi (GPSR)",
  ce: "CE uygunluk beyanı",
  textile: "Lif içeriği bilgisi",
  toy: "Oyuncak güvenlik belgeleri",
  cosmetics: "Kozmetik bildirim ve sorumlu kişi",
  fcm: "Gıdayla temas uygunluk beyanı",
  "food-business": "Gıda etiket bilgileri",
};

export const MARKETPLACES = {
  AMAZON: "Amazon.de",
  EBAY: "eBay.de",
  WEBSHOP: "Kendi Almanca mağazanız",
} as const;
export type MarketplaceCode = keyof typeof MARKETPLACES;

export interface MarketplaceFit {
  code: MarketplaceCode;
  name: string;
  feePct: number;
  requirements: string[];
  /** Birim ekonomi (satış fiyatı ve maliyet girildiyse) */
  unit: {
    netCents: number;
    feeCents: number;
    fulfillmentCents: number;
    shippingCents: number;
    profitCents: number;
    marginPct: number;
  } | null;
}

/**
 * Kanal başına gereksinim ve birim kâr. Depo hizmeti olarak sipariş hacmine göre pick & pack ücreti
 * kullanılır. Komisyonlar yaklaşık varsayılandır (catalog.CHANNEL_FEE_PCT, TODO(verify)).
 */
export function marketplaceFit(
  o: OfferInput,
  checklistIds: string[],
  ordersPerMonth: number,
): MarketplaceFit[] {
  const reqs = checklistIds.filter((id) => id in MARKETPLACE_REQ).map((id) => MARKETPLACE_REQ[id]!);
  const fulfil = pickPackRate(ordersPerMonth);
  return (Object.keys(MARKETPLACES) as MarketplaceCode[]).map((code) => {
    const feePct = CHANNEL_FEE_PCT[code];
    const unit =
      o.sellGrossCents > 0 && o.unitCostCents > 0
        ? (() => {
            const u = unitProfit({
              sellGrossCents: o.sellGrossCents,
              wholesaleCents: o.unitCostCents + fulfil,
              feePct,
              shippingCents: o.shipToBuyerCents,
            });
            return {
              netCents: u.netCents,
              feeCents: u.feeCents,
              fulfillmentCents: fulfil,
              shippingCents: o.shipToBuyerCents,
              profitCents: u.profitCents,
              marginPct: u.marginPct,
            };
          })()
        : null;
    return { code, name: MARKETPLACES[code], feePct, requirements: reqs, unit };
  });
}

export interface TimelineStep {
  weeks: string;
  title: string;
}

/** Tahmini yol haritası (hafta). TODO(verify): partner noter ve Finanzamt süreleriyle güncellenecek. */
export function timeline(code: ScenarioCode, marketplace: boolean): TimelineStep[] {
  const setup: TimelineStep[] =
    code === "VAT_ONLY"
      ? [
          { weeks: "1. hafta", title: "Teklif onayı, belgelerin toplanması" },
          { weeks: "1–2. hafta", title: "Almanya KDV kaydı başvurusu (Steuerberater ile)" },
          { weeks: "Kayıt beklenirken", title: "EORI, LUCID ve ürün belgelerinin hazırlanması" },
        ]
      : [
          { weeks: "1. hafta", title: "Teklif onayı, vekâletname ve apostil (Türkiye)" },
          { weeks: "2–4. hafta", title: "Noter randevusu, şirket sözleşmesi, sermaye yatırma" },
          { weeks: "Sicil kaydı sonrası", title: "Vergi numarası ve USt-IdNr. başvurusu" },
          { weeks: "Kayıt beklenirken", title: "EORI, LUCID ve ürün belgelerinin hazırlanması" },
        ];
  const ops: TimelineStep[] = [
    { weeks: "Paralel", title: "Ürün kartları, Almanca içerik ve etiketler" },
    { weeks: "Numaralar gelince", title: "İlk sevkiyat: A.TR, gümrük, depoya mal kabul" },
  ];
  if (marketplace)
    ops.push({ weeks: "Mal kabulden sonra", title: "Amazon.de / eBay.de satışının açılması" });
  else
    ops.push({
      weeks: "Mal kabulden sonra",
      title: "Siparişlerin depodan gönderilmeye başlanması",
    });
  return [...setup, ...ops];
}
