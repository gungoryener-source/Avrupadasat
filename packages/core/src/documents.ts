/**
 * Belge türleri — ekip ve müşteri panelinde ortak liste (tek kaynak).
 * Prisma DocumentKind enum'u ile birebir aynı olmalı (documents.test.ts denetler).
 */
export const DOCUMENT_KINDS = [
  "TICARI_FATURA",
  "CEKI_LISTESI",
  "ATR",
  "CMR",
  "CE_BEYAN",
  "SIRKET",
  "VERGI",
  "MUHASEBE",
  "SOZLESME",
  "VEKALETNAME",
  "APOSTIL_TERCUME",
  "TEST_RAPORU",
  "LUCID_BELGE",
  "WEEE_BELGE",
  "KOZMETIK_CPNP",
  "ETIKET_AMBALAJ",
  "IOSS",
  "DIGER",
] as const;
export type DocumentKindKey = (typeof DOCUMENT_KINDS)[number];

export const DOC_KIND_LABEL: Record<DocumentKindKey, string> = {
  TICARI_FATURA: "Ticari fatura",
  CEKI_LISTESI: "Çeki listesi",
  ATR: "A.TR dolaşım belgesi",
  CMR: "CMR",
  CE_BEYAN: "CE uygunluk beyanı",
  SIRKET: "Şirket belgesi",
  VERGI: "Vergi belgesi",
  MUHASEBE: "Muhasebe belgesi",
  SOZLESME: "Sözleşme",
  VEKALETNAME: "Vekâletname",
  APOSTIL_TERCUME: "Apostil / yeminli tercüme",
  TEST_RAPORU: "Test raporu / GPSR teknik dosyası",
  LUCID_BELGE: "LUCID kayıt belgesi",
  WEEE_BELGE: "WEEE kayıt belgesi",
  KOZMETIK_CPNP: "Kozmetik güvenlik raporu / CPNP bildirimi",
  ETIKET_AMBALAJ: "Etiket ve ambalaj örneği",
  IOSS: "IOSS belgesi",
  DIGER: "Diğer",
};

/** Belge türleri grupları (yükleme ekranında seçim kolaylığı) */
export const DOC_KIND_GROUPS: { label: string; kinds: DocumentKindKey[] }[] = [
  { label: "Sevkiyat ve gümrük", kinds: ["TICARI_FATURA", "CEKI_LISTESI", "ATR", "CMR", "IOSS"] },
  {
    label: "Ürün uygunluğu",
    kinds: [
      "CE_BEYAN",
      "TEST_RAPORU",
      "KOZMETIK_CPNP",
      "ETIKET_AMBALAJ",
      "LUCID_BELGE",
      "WEEE_BELGE",
    ],
  },
  {
    label: "Şirket ve vergi",
    kinds: ["SIRKET", "VEKALETNAME", "APOSTIL_TERCUME", "VERGI", "MUHASEBE", "SOZLESME"],
  },
  { label: "Diğer", kinds: ["DIGER"] },
];
