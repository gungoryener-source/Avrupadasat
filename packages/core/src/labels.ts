import { STAGE_NAMES } from "./shipment-stages";

/** Kullanıcıya görünen Türkçe etiketler — web, worker (e-posta) ve mobil aynı kaynağı kullanır */
export const STEP_LABEL = {
  VEKALETNAME: "Türk noterinde vekâletname",
  APOSTIL: "Apostil ve yeminli tercüme",
  NOTER: "Alman noterinde kuruluş",
  TICARET_SICILI: "Ticaret siciline kayıt",
  VERGI_NO: "Vergi numarası (Steuernummer)",
  UST_ID: "KDV kimlik no (USt-IdNr.)",
  EORI: "EORI gümrük numarası",
  LUCID: "LUCID ambalaj kaydı",
  GEWERBE: "Ticari faaliyet bildirimi (Gewerbeanmeldung)",
  TRANSPARENZ: "Şeffaflık sicili (Transparenzregister)",
  BANKA: "Şirket banka hesabı",
  WEEE: "WEEE kaydı (stiftung ear)",
  GPSR_SORUMLU: "GPSR AB sorumlu kişi",
  FISKAL_TEMSILCI: "Mali temsilci (Fiskalvertretung)",
} as const;

export const STEP_STATUS = {
  BEKLIYOR: "Bekliyor",
  SURUYOR: "Sürüyor",
  TAMAM: "Tamam",
  SORUN: "Sorun",
} as const;

/** Sevkiyat aşaması adları — tek kaynak shipment-stages.ts */
export const STAGE_LABEL = {
  FABRIKA: STAGE_NAMES.tr.FABRIKA,
  TR_CIKIS: STAGE_NAMES.tr.TR_CIKIS,
  AB_GIRIS: STAGE_NAMES.tr.AB_GIRIS,
  GUMRUK: STAGE_NAMES.tr.GUMRUK,
  DEPO_KABUL: STAGE_NAMES.tr.DEPO_KABUL,
} as const;

/** Uygunluk formu yanıt etiketleri (site ve ekip paneli) */
export const LEAD_CHANNEL_LABEL = {
  amazon: "Amazon.de",
  ebay: "eBay.de",
  webshop: "Kendi web mağazası",
  b2b: "Toptan / B2B satış",
  unsure: "Henüz karar vermedim",
} as const;

export const LEAD_EXPORT_STATUS_LABEL = {
  none: "Henüz ihracat yapmıyoruz",
  non_eu: "AB dışına ihracat yapıyoruz",
  eu_parcel: "AB'ye paketle (tek tek) satıyoruz",
  eu_bulk: "AB'ye toptan veya toplu sevkiyat yapıyoruz",
} as const;
