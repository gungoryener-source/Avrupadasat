/**
 * Sevkiyat aşamaları — tek kaynak: sıra, adlar (tr/de/en) ve ilerleme kuralı.
 * Kural: sevkiyatın kayıtlı aşaması "şu an"dır; öncekiler tamamlandı, sonrakiler bekliyor.
 * Depo kabul işlenince (receivedAt) son adım "Stokta" tamamlanır.
 */
export const SHIPMENT_STAGES = ["FABRIKA", "TR_CIKIS", "AB_GIRIS", "GUMRUK", "DEPO_KABUL"] as const;
export type ShipmentStageKey = (typeof SHIPMENT_STAGES)[number];
export type ProgressKey = ShipmentStageKey | "STOK";
export type StageLocale = "tr" | "de" | "en";

export const STAGE_NAMES: Record<StageLocale, Record<ProgressKey, string>> = {
  tr: {
    FABRIKA: "Fabrikadan çıkış",
    TR_CIKIS: "Türkiye çıkış gümrüğü",
    AB_GIRIS: "AB giriş",
    GUMRUK: "Alman gümrüğü",
    DEPO_KABUL: "Depoya kabul",
    STOK: "Stokta",
  },
  de: {
    FABRIKA: "Abholung ab Werk",
    TR_CIKIS: "Ausfuhrzoll Türkei",
    AB_GIRIS: "EU-Eingang",
    GUMRUK: "Deutscher Zoll",
    DEPO_KABUL: "Wareneingang",
    STOK: "Eingelagert",
  },
  en: {
    FABRIKA: "Factory pickup",
    TR_CIKIS: "Turkish export customs",
    AB_GIRIS: "EU entry",
    GUMRUK: "German customs",
    DEPO_KABUL: "Warehouse receipt",
    STOK: "In stock",
  },
};

export function stageName(key: ProgressKey, locale: StageLocale = "tr"): string {
  return STAGE_NAMES[locale][key];
}

export type ProgressStep = { key: ProgressKey; done: boolean; current: boolean };

/** Zaman çizelgesi adımları: kayıtlı aşama "current"; depo kabul edildiyse hepsi tamam */
export function shipmentProgress(stage: ShipmentStageKey, received: boolean): ProgressStep[] {
  const idx = SHIPMENT_STAGES.indexOf(stage);
  const steps: ProgressStep[] = SHIPMENT_STAGES.map((key, i) => ({
    key,
    done: received || i < idx,
    current: !received && i === idx,
  }));
  steps.push({ key: "STOK", done: received, current: false });
  return steps;
}

/** Müşteriye/ekibe gösterilecek tek satırlık mevcut durum */
export function currentStageName(
  stage: ShipmentStageKey,
  received: boolean,
  locale: StageLocale = "tr",
): string {
  return stageName(received ? "STOK" : stage, locale);
}
