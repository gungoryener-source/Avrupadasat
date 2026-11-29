/**
 * Kuruluş/kayıt adımları ↔ şirket alanları — tek kaynak.
 * Bir adım "Tamam" yapılırken o adımın ürettiği resmî değer zorunludur ve Tenant kaydına yazılır.
 * Şirketim, Vergi ve Muhasebe, ekip paneli müşteri detayı bu alanları aynı kayıttan okur.
 *
 * Biçimler yalnız yazım hatasını yakalamak içindir; resmî doğrulama yerine geçmez.
 * TODO(verify): EORI, LUCID ve WEEE numara biçimleri ilgili kurum kayıtlarıyla teyit edilecek.
 */

export type CompanyField =
  | "registerNumber"
  | "registerCourt"
  | "registeredAt"
  | "taxNumber"
  | "vatId"
  | "eoriNumber"
  | "lucidNumber"
  | "iban"
  | "weeeNumber";

export const COMPANY_FIELD_LABEL: Record<CompanyField, string> = {
  registerNumber: "Sicil numarası",
  registerCourt: "Sicil mahkemesi (Amtsgericht)",
  registeredAt: "Tescil tarihi",
  taxNumber: "Vergi numarası (Steuernummer)",
  vatId: "USt-IdNr.",
  eoriNumber: "EORI numarası",
  lucidNumber: "LUCID kayıt numarası",
  iban: "Şirket IBAN",
  weeeNumber: "WEEE kayıt numarası",
};

export const COMPANY_FIELD_HINT: Partial<Record<CompanyField, string>> = {
  registerNumber: "HRB 123456",
  registerCourt: "Amtsgericht Berlin-Charlottenburg",
  taxNumber: "12/345/67890",
  vatId: "DE123456789",
  eoriNumber: "DE1234567890123",
  lucidNumber: "DE1234567890123",
  iban: "DE89 3704 0044 0532 0130 00",
  weeeNumber: "DE 12345678",
};

/** Hangi adım "Tamam" olurken hangi alanları zorunlu kılar */
export const STEP_FIELDS = {
  VEKALETNAME: [],
  APOSTIL: [],
  NOTER: [],
  TICARET_SICILI: ["registerNumber", "registerCourt", "registeredAt"],
  VERGI_NO: ["taxNumber"],
  UST_ID: ["vatId"],
  EORI: ["eoriNumber"],
  LUCID: ["lucidNumber"],
  GEWERBE: [],
  TRANSPARENZ: [],
  BANKA: ["iban"],
  WEEE: ["weeeNumber"],
  GPSR_SORUMLU: [],
  FISKAL_TEMSILCI: [],
} as const satisfies Record<string, readonly CompanyField[]>;

export type RegistrationStepKey = keyof typeof STEP_FIELDS;

const compact = (v: string) => v.replace(/\s+/g, "").toUpperCase();

/** Değeri normalleştirir ve doğrular; hata varsa Türkçe mesaj döner */
export function normalizeCompanyField(
  field: CompanyField,
  raw: string,
): { ok: true; value: string } | { ok: false; error: string } {
  const v = raw.trim();
  if (!v) return { ok: false, error: `${COMPANY_FIELD_LABEL[field]} zorunlu` };
  switch (field) {
    case "registerNumber": {
      const m = /^(HRA|HRB|GNR|PR|VR)\s*(\d{1,7})\s*([A-Z]{1,2})?$/i.exec(v);
      if (!m) return { ok: false, error: "Sicil no biçimi: HRB 123456 (veya HRA …)" };
      return {
        ok: true,
        value: `${m[1]!.toUpperCase()} ${m[2]}${m[3] ? ` ${m[3].toUpperCase()}` : ""}`,
      };
    }
    case "registerCourt":
      return v.length >= 3 && v.length <= 80
        ? { ok: true, value: v }
        : { ok: false, error: "Mahkeme adı 3–80 karakter olmalı" };
    case "registeredAt": {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`)))
        return { ok: false, error: "Tescil tarihi geçersiz" };
      return { ok: true, value: v };
    }
    case "taxNumber": {
      const digits = v.replace(/\D/g, "");
      if (!/^[\d/\s-]+$/.test(v) || digits.length < 10 || digits.length > 13)
        return { ok: false, error: "Steuernummer 10–13 rakam olmalı (ör. 12/345/67890)" };
      return { ok: true, value: v.replace(/\s+/g, "") };
    }
    case "vatId": {
      const c = compact(v);
      return /^DE\d{9}$/.test(c)
        ? { ok: true, value: c }
        : { ok: false, error: "USt-IdNr. biçimi: DE + 9 rakam" };
    }
    case "eoriNumber": {
      const c = compact(v);
      return /^DE[0-9A-Z]{1,15}$/.test(c)
        ? { ok: true, value: c }
        : { ok: false, error: "EORI biçimi: DE + en çok 15 harf/rakam" };
    }
    case "iban": {
      const c = compact(v);
      if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(c) || !ibanChecksumOk(c))
        return { ok: false, error: "IBAN geçersiz (ülke kodu + kontrol hanesi doğrulanamadı)" };
      return { ok: true, value: c };
    }
    case "weeeNumber": {
      const c = compact(v);
      return /^DE\d{8}$/.test(c)
        ? { ok: true, value: `DE ${c.slice(2)}` }
        : { ok: false, error: "WEEE kayıt no biçimi: DE + 8 rakam" };
    }
    case "lucidNumber": {
      const c = compact(v);
      return /^DE\d{13}$/.test(c)
        ? { ok: true, value: c }
        : { ok: false, error: "LUCID kayıt no biçimi: DE + 13 rakam" };
    }
  }
}

/** ISO 13616 mod-97 kontrolü */
export function ibanChecksumOk(iban: string): boolean {
  const r = (iban.slice(4) + iban.slice(0, 4))
    .split("")
    .map((ch) => (/[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch))
    .join("");
  let mod = 0;
  for (let i = 0; i < r.length; i += 7) mod = Number(String(mod) + r.slice(i, i + 7)) % 97;
  return mod === 1;
}

/** IBAN'ı maskeli gösterir (yalnız son 4) */
export function maskIban(iban: string): string {
  return `${iban.slice(0, 4)} •••• •••• ${iban.slice(-4)}`;
}

/** Kayıtlı şirket değerlerine göre, "Tamam" görünen ama değeri eksik adımlar */
export function missingStepValues(
  step: RegistrationStepKey,
  values: Partial<Record<CompanyField, unknown>>,
): CompanyField[] {
  return STEP_FIELDS[step].filter((f) => values[f] == null || values[f] === "");
}
