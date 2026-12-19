/**
 * Herkese açık "Almanya'ya ithalat maliyeti" hesaplayıcısının mantığı.
 * İki modeli sipariş başına karşılaştırır:
 *  A) Paket: Türkiye'den alıcıya doğrudan kargo (B2C, her sipariş ayrı gümrük işlemi)
 *  B) Depo: Toplu (palet) ithalat → Almanya deposu → yurt içi gönderim
 *
 * Tüm tutarlar net (KDV hariç) EUR cent. KDV karşılaştırmaya katılmaz: her iki modelde satış
 * fiyatı üzerinden Almanya KDV'si doğar; depo modelinde ithalat KDV'si indirilebilir (Vorsteuer),
 * yalnız nakit akışı etkisi vardır. Sonuçlar tahmindir; kesin tutar teklifte ve gümrük beyanında.
 */
import { dropshipShippingEstimate, freightDefaults, operations, packages } from "./pricing";

/**
 * Düşük değerli gönderi (≤ €150 içsel değer) için geçici sabit gümrük vergisi: kalem (tarife
 * satırı) başına €3, 1.7.2026–1.7.2028 (Konsey Tüzüğü (AB) 2026/382). Yalnız B2C gönderilerde.
 * TODO(verify): Türkiye menşeli ve A.TR belgeli B2C gönderilerde uygulanma şekli gümrük
 * müşaviriyle teyit edilecek (Gümrük Birliği kapsamındaki sanayi ürünleri).
 */
export const LOW_VALUE = {
  limitCents: 15_000,
  flatDutyPerItemTypeCents: 300,
  from: "2026-07-01",
  until: "2028-07-01",
  legal: "Konsey Tüzüğü (AB) 2026/382",
} as const;

export const VAT_RATES = [19, 7] as const;
export type VatRate = (typeof VAT_RATES)[number];

/** Tahmini kargo varsayılanları (fiyat listesindeki dropship tahminlerinin ortası) */
const mid = (r: { minCents: number; maxCents: number }) =>
  Math.round((r.minCents + r.maxCents) / 2);
const BASE_KG = 2;

export function defaultParcelShippingCents(weightKg: number): number {
  const r = dropshipShippingEstimate.TR;
  return mid(r) + Math.max(0, Math.ceil(weightKg - BASE_KG)) * r.extraPerKgCents;
}
export function defaultDomesticShippingCents(weightKg: number): number {
  const r = dropshipShippingEstimate.DE;
  return mid(r) + Math.max(0, Math.ceil(weightKg - BASE_KG)) * r.extraPerKgCents;
}

export type SubscriptionChoice = "NONE" | "OPERASYON" | "PAZARA_GIRIS";

export interface LandedInput {
  /** Ürün birim değeri (fatura, net) */
  unitValueCents: number;
  /** Sipariş başına adet */
  unitsPerOrder: number;
  /** Sipariş başına farklı ürün kalemi (tarife satırı) — €3 sabit vergi bunun üzerinden */
  itemTypesPerOrder: number;
  /** Ad valorem gümrük vergisi (%); null = bilinmiyor (spesifik vergi veya GTİP girilmedi) */
  dutyPct: number | null;
  vatPct: VatRate;
  ordersPerMonth: number;
  // A) Paket
  parcelShippingCents: number;
  /** Kargo firmasının gümrük işlem/beyan ücreti (gönderi başına, isteğe bağlı) */
  parcelClearanceCents: number;
  // B) Depo
  unitsPerPallet: number;
  palletsPerShipment: number;
  /** TR → DE palet başı navlun; null = girilmedi */
  palletFreightCents: number | null;
  /** Gümrük müşaviri (sevkiyat başı); null = girilmedi */
  brokerPerShipmentCents: number | null;
  /** Depoda ortalama kaç aylık stok tutulacak */
  stockMonths: number;
  /** Depodan gönderim (toplama, paketleme, DE kargo) sipariş başına */
  domesticShippingCents: number;
  subscription: SubscriptionChoice;
}

export interface Line {
  label: string;
  cents: number | null;
  note?: string;
}

export interface ModelResult {
  lines: Line[];
  /** Sipariş başına toplam; eksik kalem varsa yalnız bilinenlerin toplamı */
  perOrderCents: number;
  complete: boolean;
  missing: string[];
}

export interface LandedResult {
  orderValueCents: number;
  parcel: ModelResult & { lowValue: boolean };
  warehouse: ModelResult & {
    pallets: number;
    shipmentsPerMonth: number;
    /** Sevkiyat başına ithalat KDV'si (indirilebilir; nakit akışı) */
    importVatPerShipmentCents: number | null;
  };
  /** (paket − depo) × aylık sipariş; iki model de tamsa */
  monthlyDifferenceCents: number | null;
  notes: string[];
}

function check(i: LandedInput) {
  const ints: (keyof LandedInput)[] = [
    "unitValueCents",
    "unitsPerOrder",
    "itemTypesPerOrder",
    "ordersPerMonth",
    "parcelShippingCents",
    "parcelClearanceCents",
    "unitsPerPallet",
    "palletsPerShipment",
    "domesticShippingCents",
  ];
  for (const k of ints) {
    const v = i[k] as number;
    if (!Number.isFinite(v) || v < 0) throw new RangeError(`${k} negatif veya geçersiz`);
  }
  if (i.unitsPerOrder < 1 || i.unitsPerPallet < 1 || i.palletsPerShipment < 1)
    throw new RangeError("Adet ve palet değerleri en az 1 olmalı");
  if (i.itemTypesPerOrder < 1 || i.itemTypesPerOrder > i.unitsPerOrder)
    throw new RangeError("Kalem sayısı 1 ile sipariş adedi arasında olmalı");
  if (i.dutyPct !== null && (i.dutyPct < 0 || i.dutyPct > 100))
    throw new RangeError("Gümrük vergisi %0–100 olmalı");
  if (!Number.isFinite(i.stockMonths) || i.stockMonths <= 0 || i.stockMonths > 24)
    throw new RangeError("Stok süresi 0–24 ay olmalı");
  if (!VAT_RATES.includes(i.vatPct)) throw new RangeError("KDV oranı 19 veya 7 olmalı");
}

const pct = (base: number, p: number) => Math.round((base * p) / 100);
const sum = (lines: Line[]) => lines.reduce((s, l) => s + (l.cents ?? 0), 0);

export function subscriptionMonthlyCents(choice: SubscriptionChoice, pallets: number): number {
  if (choice === "NONE") return 0;
  if (choice === "OPERASYON") return packages.OPERASYON.monthly;
  return pallets >= packages.PAZARA_GIRIS.largeFromPallets
    ? packages.PAZARA_GIRIS.monthlyLarge
    : packages.PAZARA_GIRIS.monthly;
}

export function landedCost(i: LandedInput): LandedResult {
  check(i);
  const notes: string[] = [];
  const orderValue = i.unitValueCents * i.unitsPerOrder;

  // ---- A) Paket ----
  const lowValue = orderValue <= LOW_VALUE.limitCents;
  const pMissing: string[] = [];
  let pDuty: number | null;
  let pDutyNote: string;
  if (lowValue) {
    pDuty = LOW_VALUE.flatDutyPerItemTypeCents * i.itemTypesPerOrder;
    pDutyNote = `≤ €150 gönderi: kalem başına €3 sabit vergi (${LOW_VALUE.legal}, ${LOW_VALUE.until.slice(0, 4)} ortasına kadar)`;
  } else if (i.dutyPct !== null) {
    pDuty = pct(orderValue + i.parcelShippingCents, i.dutyPct);
    pDutyNote = `%${i.dutyPct} × (ürün + kargo)`;
  } else {
    pDuty = null;
    pDutyNote = "Vergi oranı bilinmiyor";
    pMissing.push("gümrük vergisi oranı");
  }
  const pLines: Line[] = [
    { label: "TR → DE kargo (paket)", cents: i.parcelShippingCents },
    { label: "Gümrük vergisi", cents: pDuty, note: pDutyNote },
    {
      label: "Kargo firması gümrük işlem ücreti",
      cents: i.parcelClearanceCents,
      ...(i.parcelClearanceCents === 0
        ? { note: "Girilmedi (genelde gönderi başı ücret alınır)" }
        : {}),
    },
  ];

  // ---- B) Depo ----
  const wMissing: string[] = [];
  const unitsPerMonth = i.ordersPerMonth * i.unitsPerOrder;
  const shipmentUnits = i.unitsPerPallet * i.palletsPerShipment;
  const pallets =
    unitsPerMonth > 0 ? Math.ceil((unitsPerMonth * i.stockMonths) / i.unitsPerPallet) : 0;
  const shipmentsPerMonth = unitsPerMonth / shipmentUnits;

  const freightPerUnit =
    i.palletFreightCents === null ? null : i.palletFreightCents / i.unitsPerPallet;
  if (freightPerUnit === null) wMissing.push("palet navlunu");
  const brokerPerUnit =
    i.brokerPerShipmentCents === null ? null : i.brokerPerShipmentCents / shipmentUnits;
  if (brokerPerUnit === null) wMissing.push("gümrük müşaviri ücreti");

  let wDutyPerUnit: number | null = null;
  if (i.dutyPct === null) wMissing.push("gümrük vergisi oranı");
  else wDutyPerUnit = ((i.unitValueCents + (freightPerUnit ?? 0)) * i.dutyPct) / 100;

  const storagePerOrder =
    i.ordersPerMonth > 0 ? (pallets * operations.storagePerPalletMonth) / i.ordersPerMonth : 0;
  const subMonthly = subscriptionMonthlyCents(i.subscription, pallets);
  const subPerOrder = i.ordersPerMonth > 0 ? subMonthly / i.ordersPerMonth : 0;

  const per = (v: number | null) => (v === null ? null : Math.round(v * i.unitsPerOrder));
  const wLines: Line[] = [
    { label: "TR → DE navlun (palet, sipariş payı)", cents: per(freightPerUnit) },
    { label: "Gümrük müşaviri (sipariş payı)", cents: per(brokerPerUnit) },
    {
      label: "Gümrük vergisi",
      cents: per(wDutyPerUnit),
      ...(i.dutyPct !== null ? { note: `%${i.dutyPct} × (ürün + navlun)` } : {}),
    },
    {
      label: "Depolama (sipariş payı)",
      cents: Math.round(storagePerOrder),
      note: `${pallets} palet × €${(operations.storagePerPalletMonth / 100).toFixed(0)}/ay`,
    },
    { label: "Depodan gönderim (toplama, paketleme, DE kargo)", cents: i.domesticShippingCents },
  ];
  if (i.subscription !== "NONE")
    wLines.push({
      label: `${packages[i.subscription].name} paketi (sipariş payı)`,
      cents: Math.round(subPerOrder),
    });

  const importVatPerShipment =
    wDutyPerUnit === null || freightPerUnit === null
      ? null
      : Math.round(
          ((i.unitValueCents + freightPerUnit + wDutyPerUnit) * shipmentUnits * i.vatPct) / 100,
        );

  const parcel = {
    lines: pLines,
    perOrderCents: sum(pLines),
    complete: pMissing.length === 0,
    missing: pMissing,
    lowValue,
  };
  const warehouse = {
    lines: wLines,
    perOrderCents: sum(wLines),
    complete: wMissing.length === 0,
    missing: [...new Set(wMissing)],
    pallets,
    shipmentsPerMonth,
    importVatPerShipmentCents: importVatPerShipment,
  };

  notes.push(
    "Ürün bedeli her iki modelde aynıdır ve toplamlara katılmaz; tablo yalnız ithalat ve teslim maliyetini gösterir.",
    `KDV karşılaştırmaya katılmaz: satışta %${i.vatPct} Almanya KDV'si her iki modelde de doğar. Paket modelinde ≤ €150 gönderilerde KDV satışta IOSS ile, üstünde ithalatta tahsil edilir.`,
    "Depo modeli için Almanya'da KDV kaydı gerekir; ithalat KDV'si beyannamede indirilir (nakit akışı etkisi).",
  );
  if (i.dutyPct === 0)
    notes.push("%0 oran Gümrük Birliği kapsamında A.TR dolaşım belgesiyle geçerlidir.");

  return {
    orderValueCents: orderValue,
    parcel,
    warehouse,
    monthlyDifferenceCents:
      parcel.complete && warehouse.complete
        ? (parcel.perOrderCents - warehouse.perOrderCents) * i.ordersPerMonth
        : null,
    notes,
  };
}

/** Formun başlangıç değerleri (fiyat listesindeki tahminlerden; navlun listede yoksa boş) */
export function defaultLandedInput(): LandedInput {
  return {
    unitValueCents: 2_000,
    unitsPerOrder: 1,
    itemTypesPerOrder: 1,
    dutyPct: null,
    vatPct: 19,
    ordersPerMonth: 300,
    parcelShippingCents: defaultParcelShippingCents(1),
    parcelClearanceCents: 0,
    unitsPerPallet: 200,
    palletsPerShipment: 4,
    palletFreightCents: freightDefaults.perPalletCents,
    brokerPerShipmentCents: freightDefaults.brokerPerShipmentCents,
    stockMonths: 2,
    domesticShippingCents: defaultDomesticShippingCents(1),
    subscription: "OPERASYON",
  };
}
