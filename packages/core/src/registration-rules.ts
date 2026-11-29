/**
 * Hangi kuruluş/kayıt adımı hangi firmaya uygulanır — koşullu adımlar.
 *
 * HUKUKİ/VERGİSEL KARAR DEĞİLDİR: Bu varsayılanlar iş akışını düzenlemek içindir; her firma için
 * gereklilik avukat / vergi danışmanı / gümrük müşaviri tarafından teyit edilir. Ekip, firma bazında
 * bir adımı "Gerekli değil" işaretleyebilir (RegistrationTask.notRequired).
 * TODO(verify): kuralların tamamı danışman onayına bağlı.
 */
import type { RegistrationStepKey } from "./registration";

export type CompanyFormKey = "UG" | "GMBH" | "NONE";

export interface RuleInput {
  companyForm: CompanyFormKey | null;
  sellsElectronics: boolean;
}

export const STEP_ORDER: readonly RegistrationStepKey[] = [
  "VEKALETNAME",
  "APOSTIL",
  "NOTER",
  "TICARET_SICILI",
  "GEWERBE",
  "TRANSPARENZ",
  "BANKA",
  "VERGI_NO",
  "UST_ID",
  "FISKAL_TEMSILCI",
  "EORI",
  "LUCID",
  "WEEE",
  "GPSR_SORUMLU",
];

/** Her adımın neden uygulandığı (ekip panelinde açıklama) */
export const STEP_RULE_NOTE: Partial<Record<RegistrationStepKey, string>> = {
  GEWERBE: "Almanya'da kurulan şirket (GmbH/UG) için",
  TRANSPARENZ: "Almanya'da kurulan şirket (GmbH/UG) için",
  BANKA: "Almanya'da kurulan şirket (GmbH/UG) için",
  FISKAL_TEMSILCI: "Almanya'da şirketi olmayan (Türk şirketi) satıcı için olası gereklilik",
  WEEE: "Elektrikli/elektronik ürün satan firmalar için",
  GPSR_SORUMLU: "AB'ye ürün süren her firma için",
};

/** Şirket kuruluşuna bağlı adımlar (Alman şirketi kurulmuyorsa uygulanmaz) */
const GERMAN_COMPANY_ONLY: readonly RegistrationStepKey[] = [
  "NOTER",
  "TICARET_SICILI",
  "GEWERBE",
  "TRANSPARENZ",
  "BANKA",
];

/** Varsayılan kural: adım bu firmaya uygulanır mı? */
export function stepApplies(step: RegistrationStepKey, f: RuleInput): boolean {
  // Şirket türü henüz belirlenmediyse kuruluş adımları gösterilir (en olası yol), mali temsilci gösterilmez
  if (GERMAN_COMPANY_ONLY.includes(step)) return f.companyForm !== "NONE";
  if (step === "FISKAL_TEMSILCI") return f.companyForm === "NONE";
  if (step === "WEEE") return f.sellsElectronics;
  return true;
}

export function applicableSteps(f: RuleInput): RegistrationStepKey[] {
  return STEP_ORDER.filter((s) => stepApplies(s, f));
}

/** Adım belgesi yüklenecekse varsayılan belge türü */
export const STEP_DOC_KIND: Partial<Record<RegistrationStepKey, string>> = {
  VEKALETNAME: "VEKALETNAME",
  APOSTIL: "APOSTIL_TERCUME",
  NOTER: "SIRKET",
  TICARET_SICILI: "SIRKET",
  GEWERBE: "SIRKET",
  TRANSPARENZ: "SIRKET",
  BANKA: "SIRKET",
  VERGI_NO: "VERGI",
  UST_ID: "VERGI",
  FISKAL_TEMSILCI: "SOZLESME",
  EORI: "VERGI",
  LUCID: "LUCID_BELGE",
  WEEE: "WEEE_BELGE",
  GPSR_SORUMLU: "TEST_RAPORU",
};
