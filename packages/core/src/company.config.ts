/**
 * Yasal şirket bilgileri (Impressum, KVKK/gizlilik "veri sorumlusu", hesap silme iletişimi, iletişim sayfası).
 * Değerler ortam değişkenlerinden okunur; koda yazılmaz. Eksik alan, metinde köşeli parantezli yer tutucu
 * olarak kalır ve derleme sırasında uyarı verilir (bkz. companyProblems).
 * Hukuki içerik kararı burada verilmez — yalnız alanlar doldurulur (CLAUDE.md § 4).
 */
import { brand } from "./brand.config";

const v = (k: string) => (process.env[k] ?? "").trim();

export function company() {
  return {
    /** Unvan, ör. "Avrupadasat GmbH" */
    name: v("COMPANY_NAME"),
    street: v("COMPANY_STREET"),
    zip: v("COMPANY_ZIP"),
    city: v("COMPANY_CITY"),
    country: v("COMPANY_COUNTRY") || "Deutschland",
    /** Yetkili(ler) / Geschäftsführer, virgülle */
    managingDirectors: v("COMPANY_MANAGING_DIRECTORS"),
    registerCourt: v("COMPANY_REGISTER_COURT"),
    registerNumber: v("COMPANY_REGISTER_NUMBER"),
    vatId: v("COMPANY_VAT_ID"),
    /** Steuernummer (USt-IdNr yoksa faturada zorunlu) */
    taxNumber: v("COMPANY_TAX_NUMBER"),
    /** Fatura ödeme bilgisi */
    iban: v("COMPANY_IBAN"),
    bic: v("COMPANY_BIC"),
    bank: v("COMPANY_BANK"),
    /** Veri koruma görevlisi (varsa) */
    dpo: v("COMPANY_DPO"),
    email: v("COMPANY_EMAIL") || brand.contact.email,
    phone: v("COMPANY_PHONE"),
  };
}

export type Company = ReturnType<typeof company>;

/** İletişim kanalları (iletişim sayfası, sabit WhatsApp butonu, JSON-LD) */
export function contact() {
  const c = company();
  return {
    email: c.email,
    /** Uluslararası biçim, ör. "+49 30 1234567" */
    phone: v("CONTACT_PHONE") || c.phone,
    /** Uluslararası biçim; boşsa WhatsApp butonu gösterilmez */
    whatsapp: v("CONTACT_WHATSAPP") || brand.contact.whatsapp,
    /** Ziyaret/yazışma adresi (tek satır); boşsa şirket adresi */
    address: v("CONTACT_ADDRESS") || companyAddress(c),
  };
}

export function companyAddress(c: Company = company()): string {
  const line2 = [c.zip, c.city].filter(Boolean).join(" ");
  return [c.street, line2, c.street || line2 ? c.country : ""].filter(Boolean).join(", ");
}

/** wa.me bağlantısı için yalnız rakamlar */
export function whatsappHref(n: string): string | null {
  const digits = n.replace(/\D/g, "");
  return digits.length >= 8 ? `https://wa.me/${digits}` : null;
}

/** Impressum için zorunlu alanlardan eksik olanlar (derleme uyarısı) */
export function companyProblems(c: Company = company()): string[] {
  const need: [keyof Company, string][] = [
    ["name", "COMPANY_NAME"],
    ["street", "COMPANY_STREET"],
    ["zip", "COMPANY_ZIP"],
    ["city", "COMPANY_CITY"],
    ["managingDirectors", "COMPANY_MANAGING_DIRECTORS"],
    ["registerCourt", "COMPANY_REGISTER_COURT"],
    ["registerNumber", "COMPANY_REGISTER_NUMBER"],
    ["vatId", "COMPANY_VAT_ID"],
    ["phone", "COMPANY_PHONE"],
  ];
  const out = need.filter(([k]) => !c[k]).map(([, env]) => env);
  if (c.vatId && !/^DE\d{9}$/.test(c.vatId.replace(/\s/g, "")))
    out.push("COMPANY_VAT_ID biçimi (DE + 9 rakam)");
  return out;
}

/** Fatura kesmek için gereken satıcı alanlarından eksik olanlar (§ 14 Abs. 4 UStG) */
export function invoiceSellerProblems(c: Company = company()): string[] {
  const out: string[] = [];
  if (!c.name) out.push("COMPANY_NAME");
  if (!c.street || !c.zip || !c.city) out.push("COMPANY_STREET/ZIP/CITY");
  if (!c.vatId && !c.taxNumber) out.push("COMPANY_VAT_ID veya COMPANY_TAX_NUMBER");
  if (!c.iban) out.push("COMPANY_IBAN");
  return out;
}
