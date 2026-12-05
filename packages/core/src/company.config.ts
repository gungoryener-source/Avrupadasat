/**
 * Yasal şirket bilgileri (Impressum, KVKK/gizlilik "veri sorumlusu", hesap silme iletişimi, iletişim sayfası).
 * Değerler ortam değişkenlerinden okunur; koda yazılmaz. Eksik alan, metinde köşeli parantezli yer tutucu
 * olarak kalır ve derleme sırasında uyarı verilir (bkz. companyProblems).
 * Hukuki içerik kararı burada verilmez — yalnız alanlar doldurulur (CLAUDE.md § 4).
 */
import { brand } from "./brand.config";

const v = (k: string) => (process.env[k] ?? "").trim();

/**
 * Tüzel biçim. "einzelunternehmen": sicile kayıtlı olmayan şahıs işletmesi (Kleingewerbe);
 * "ek": sicile kayıtlı tacir (e.K.); "gmbh" / "ug": sermaye şirketi. Boşsa sermaye şirketi gibi
 * davranılır (sicil ve temsilci alanları istenir). TODO(verify): biçim Steuerberater ile teyit edilir.
 */
export type LegalForm = "einzelunternehmen" | "ek" | "gmbh" | "ug" | "";

function legalForm(): LegalForm {
  const f = v("COMPANY_LEGAL_FORM")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
  if (f === "einzelunternehmen" || f === "einzelunternehmer" || f === "sahis")
    return "einzelunternehmen";
  if (f === "ek" || f === "eingetragenerkaufmann") return "ek";
  if (f === "gmbh") return "gmbh";
  if (f === "ug") return "ug";
  return "";
}

export function company() {
  const form = legalForm();
  const legalName = v("COMPANY_NAME");
  /** Şahıs işletmesinde ek işletme adı (Geschäftsbezeichnung); yalnız sahibin adıyla birlikte kullanılır */
  const tradeName = v("COMPANY_TRADE_NAME");
  return {
    /**
     * Belgelerde görünen ad. Sermaye şirketinde unvan (ör. "Avrupadasat GmbH"); şahıs işletmesinde
     * "Ad Soyad – İşletme adı" (sahibin adı her zaman görünür).
     */
    name:
      form === "einzelunternehmen" && legalName && tradeName
        ? `${legalName} – ${tradeName}`
        : legalName,
    /** Yasal ad: şirket unvanı veya şahıs işletmesinde sahibin adı soyadı */
    legalName,
    tradeName,
    legalForm: form,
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
    /** EORI numarası (gümrük belgeleri; Impressum'da zorunlu değil) */
    eori: v("COMPANY_EORI"),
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

/** Şahıs işletmesi (sicil kaydı yok, temsilci = sahibin kendisi) */
export const isSoleTrader = (c: Company = company()) => c.legalForm === "einzelunternehmen";

/** Ticaret siciline kayıt beklenir mi (GmbH, UG, e.K.; biçim boşsa da evet) */
export const hasRegister = (c: Company = company()) => c.legalForm !== "einzelunternehmen";

/**
 * Temsil satırı: şirkette "Vertreten durch: <Geschäftsführer>", tacirde "Inhaber: <ad>".
 * "Geschäftsführer" ifadesi yalnız tüzel kişilerde kullanılır.
 */
export function representation(c: Company = company()): { label: string; value: string } {
  if (c.legalForm === "einzelunternehmen" || c.legalForm === "ek")
    return { label: "Inhaber", value: c.legalName };
  return { label: "Vertreten durch", value: c.managingDirectors };
}

/** Impressum için zorunlu alanlardan eksik olanlar (derleme uyarısı) */
export function companyProblems(c: Company = company()): string[] {
  const need: [keyof Company, string][] = [
    ["legalName", "COMPANY_NAME"],
    ["street", "COMPANY_STREET"],
    ["zip", "COMPANY_ZIP"],
    ["city", "COMPANY_CITY"],
    ["phone", "COMPANY_PHONE"],
  ];
  if (!isSoleTrader(c)) {
    if (c.legalForm !== "ek") need.push(["managingDirectors", "COMPANY_MANAGING_DIRECTORS"]);
    need.push(
      ["registerCourt", "COMPANY_REGISTER_COURT"],
      ["registerNumber", "COMPANY_REGISTER_NUMBER"],
    );
  }
  const out = need.filter(([k]) => !c[k]).map(([, env]) => env);
  // § 5 Abs. 1 Nr. 6 DDG: USt-IdNr. veya (yoksa) W-IdNr.; şahıs işletmesinde biri yeterli
  if (!c.vatId) out.push("COMPANY_VAT_ID");
  if (c.vatId && !/^DE\d{9}$/.test(c.vatId.replace(/\s/g, "")))
    out.push("COMPANY_VAT_ID biçimi (DE + 9 rakam)");
  if (c.eori && !/^DE\d{1,15}$/.test(c.eori.replace(/\s/g, "")))
    out.push("COMPANY_EORI biçimi (DE + en çok 15 rakam)");
  return out;
}

/** Fatura kesmek için gereken satıcı alanlarından eksik olanlar (§ 14 Abs. 4 UStG) */
export function invoiceSellerProblems(c: Company = company()): string[] {
  const out: string[] = [];
  if (!c.legalName) out.push("COMPANY_NAME");
  if (!c.street || !c.zip || !c.city) out.push("COMPANY_STREET/ZIP/CITY");
  if (!c.vatId && !c.taxNumber) out.push("COMPANY_VAT_ID veya COMPANY_TAX_NUMBER");
  if (!c.iban) out.push("COMPANY_IBAN");
  return out;
}
