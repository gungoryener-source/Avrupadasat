/**
 * Fatura belgesi kuralları (tek kaynak): KDV uygulaması ve yasal notlar, numara serileri,
 * iptal (Storno) faturası, hizmet dönemi ve e-fatura (ZUGFeRD / Factur-X, CII) XML'i.
 * Vergisel seçim finans ekibindedir (Tenant.vatMode); burada yalnız seçime göre metin ve hesap var.
 */
import type { InvoiceLine } from "./billing";

export type VatModeCode = "DOMESTIC" | "EU_REVERSE_CHARGE" | "NON_EU_NOT_TAXABLE";

export const VAT_MODE_LABEL: Record<VatModeCode, string> = {
  DOMESTIC: "Almanya içi (KDV hesaplanır)",
  EU_REVERSE_CHARGE: "AB içi B2B, ters yükleme (§ 13b)",
  NON_EU_NOT_TAXABLE: "AB dışı B2B, Almanya'da vergiye tabi değil",
};

/**
 * Faturaya yazılan vergi notları (Almanca yasal metin + Türkçe açıklama).
 * TODO(verify): metinler Steuerberater onayından geçmeli.
 */
export const VAT_NOTE: Record<VatModeCode, { de: string; tr: string } | null> = {
  DOMESTIC: null,
  EU_REVERSE_CHARGE: {
    de: "Steuerschuldnerschaft des Leistungsempfängers (Reverse Charge, § 13b UStG, Art. 196 MwStSystRL).",
    tr: "KDV alıcı tarafından beyan edilir (ters yükleme).",
  },
  NON_EU_NOT_TAXABLE: {
    de: "Nicht im Inland steuerbare Leistung; Leistungsort beim Leistungsempfänger (§ 3a Abs. 2 UStG).",
    tr: "Hizmet yeri alıcının ülkesidir; Almanya'da KDV'ye tabi değildir.",
  },
};

/** Kalem kodlarının Almanca adı (fatura Almanca; Türkçe açıklama altında kalır) */
export const LINE_DE: Record<string, string> = {
  SUB: "Servicepaket (monatlich)",
  STORAGE: "Lagerung (Ø Palettenstellplätze)",
  INBOUND: "Wareneingang (Karton)",
  PICKPACK: "Pick & Pack (Auftrag)",
  PREFBA: "Amazon-FBA-Vorbereitung (Karton)",
  RETURNS: "Retourenbearbeitung (Artikel)",
  DISB: "Weiterberechnung Auslagen",
};

/** Fatura türüne göre uygulanan oran: yalnız yurt içinde KDV hesaplanır */
export function effectiveVatRate(mode: VatModeCode, domesticRatePct: number): number {
  return mode === "DOMESTIC" ? domesticRatePct : 0;
}

/** Ters yüklemede alıcının USt-IdNr'si faturada zorunludur */
export function vatModeProblem(
  mode: VatModeCode,
  buyerVatId: string | null | undefined,
): string | null {
  if (mode === "EU_REVERSE_CHARGE" && !buyerVatId?.trim())
    return "Ters yüklemeli faturada alıcının USt-IdNr'si zorunlu; firma kartına girin.";
  if (mode === "EU_REVERSE_CHARGE" && /^DE/i.test(buyerVatId!.trim()))
    return "Alman USt-IdNr'si olan alıcıya ters yükleme uygulanmaz; KDV türünü kontrol edin.";
  return null;
}

export type InvoiceAmounts = {
  lines: InvoiceLine[];
  netCents: number;
  vatCents: number;
  grossCents: number;
};

export function totalsFor(lines: InvoiceLine[], vatRatePct: number): InvoiceAmounts {
  const netCents = lines.reduce((s, l) => s + l.totalCents, 0);
  const vatCents = Math.round((netCents * vatRatePct) / 100);
  return { lines, netCents, vatCents, grossCents: netCents + vatCents };
}

/** İptal faturası: aynı kalemler eksi tutarla (asıl fatura silinmez, GoBD) */
export function creditNoteAmounts(a: InvoiceAmounts): InvoiceAmounts {
  return {
    lines: a.lines.map((l) => ({ ...l, unitCents: -l.unitCents, totalCents: -l.totalCents })),
    netCents: -a.netCents,
    vatCents: -a.vatCents,
    grossCents: -a.grossCents,
  };
}

/** Numara serileri: fatura AS-R-YYYY-00001, iptal AS-G-YYYY-00001 (kesintisiz, ayrı) */
export function numberPrefix(kind: "INVOICE" | "CREDIT_NOTE", year: number): string {
  return `AS-${kind === "INVOICE" ? "R" : "G"}-${year}-`;
}

export function nextNumber(prefix: string, last: string | null): string {
  const n = last ? Number(last.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(n).padStart(5, "0")}`;
}

/** "2026-11" → hizmet dönemi ilk/son günü (UTC) */
export function servicePeriod(period: string): { from: Date; to: Date } {
  const m = /^(\d{4})-(\d{2})$/.exec(period);
  if (!m) throw new Error("Dönem YYYY-AA biçiminde olmalı");
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  return { from: new Date(Date.UTC(y, mo, 1)), to: new Date(Date.UTC(y, mo + 1, 0)) };
}

/** Bir önceki ay "YYYY-AA" (aylık fatura çalışması için) */
export function previousPeriod(now = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/* ───────────── E-fatura (Factur-X / ZUGFeRD, CII, EN 16931) ───────────── */

export type EInvoiceParty = {
  name: string;
  street: string;
  zip: string;
  city: string;
  country: string; // ISO-3166 alfa-2
  vatId?: string | null;
};

export type EInvoiceInput = {
  kind: "INVOICE" | "CREDIT_NOTE";
  number: string;
  issuedAt: Date;
  dueAt: Date | null;
  period: string;
  seller: EInvoiceParty & { iban?: string | null; bic?: string | null };
  buyer: EInvoiceParty;
  vatMode: VatModeCode;
  vatRatePct: number;
  amounts: InvoiceAmounts;
  /** İptal faturasında iptal edilen faturanın numarası */
  precedingNumber?: string | null;
};

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const amt = (c: number) => (c / 100).toFixed(2);
const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");

/** KDV kategori kodu (UNCL 5305): S standart, AE ters yükleme, O kapsam dışı */
const CATEGORY: Record<VatModeCode, string> = {
  DOMESTIC: "S",
  EU_REVERSE_CHARGE: "AE",
  NON_EU_NOT_TAXABLE: "O",
};

function party(tag: string, p: EInvoiceParty) {
  return `<ram:${tag}>
      <ram:Name>${esc(p.name)}</ram:Name>
      <ram:PostalTradeAddress>
        <ram:PostcodeCode>${esc(p.zip)}</ram:PostcodeCode>
        <ram:LineOne>${esc(p.street)}</ram:LineOne>
        <ram:CityName>${esc(p.city)}</ram:CityName>
        <ram:CountryID>${esc(p.country)}</ram:CountryID>
      </ram:PostalTradeAddress>${
        p.vatId
          ? `
      <ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${esc(p.vatId)}</ram:ID></ram:SpecifiedTaxRegistration>`
          : ""
      }
    </ram:${tag}>`;
}

/**
 * Factur-X / ZUGFeRD 2.x XML (EN 16931 profili). Belge türü 380 fatura, 381 iptal/alacak.
 * TODO(verify): Almanya'da B2B e-fatura gönderme zorunluluğu kademeli (2027: ciro > 800.000 €,
 * 2028: herkes); çıktı bir doğrulayıcıyla (ör. KoSIT) test edilmeli, PDF/A-3 uyumu henüz yok.
 */
export function facturXml(i: EInvoiceInput): string {
  const cat = CATEGORY[i.vatMode];
  const sp = servicePeriod(i.period);
  const note = VAT_NOTE[i.vatMode];
  const lines = i.amounts.lines
    .map(
      (l, n) => `
    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument><ram:LineID>${n + 1}</ram:LineID></ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct><ram:Name>${esc(l.description)}</ram:Name></ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement>
        <ram:NetPriceProductTradePrice><ram:ChargeAmount>${amt(Math.abs(l.unitCents))}</ram:ChargeAmount></ram:NetPriceProductTradePrice>
      </ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery>
        <ram:BilledQuantity unitCode="C62">${i.kind === "CREDIT_NOTE" ? -l.quantity : l.quantity}</ram:BilledQuantity>
      </ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement>
        <ram:ApplicableTradeTax>
          <ram:TypeCode>VAT</ram:TypeCode>
          <ram:CategoryCode>${cat}</ram:CategoryCode>${cat === "S" ? `\n          <ram:RateApplicablePercent>${i.vatRatePct}</ram:RateApplicablePercent>` : `\n          <ram:RateApplicablePercent>0</ram:RateApplicablePercent>`}
        </ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation>
          <ram:LineTotalAmount>${amt(l.totalCents)}</ram:LineTotalAmount>
        </ram:SpecifiedTradeSettlementLineMonetarySummation>
      </ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>`,
    )
    .join("");
  const a = i.amounts;
  return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
  <rsm:ExchangedDocumentContext>
    <ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter>
  </rsm:ExchangedDocumentContext>
  <rsm:ExchangedDocument>
    <ram:ID>${esc(i.number)}</ram:ID>
    <ram:TypeCode>${i.kind === "CREDIT_NOTE" ? 381 : 380}</ram:TypeCode>
    <ram:IssueDateTime><udt:DateTimeString format="102">${ymd(i.issuedAt)}</udt:DateTimeString></ram:IssueDateTime>${
      note
        ? `\n    <ram:IncludedNote><ram:Content>${esc(note.de)}</ram:Content></ram:IncludedNote>`
        : ""
    }
  </rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>${lines}
    <ram:ApplicableHeaderTradeAgreement>
    ${party("SellerTradeParty", i.seller)}
    ${party("BuyerTradeParty", i.buyer)}
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeDelivery>
      <ram:ActualDeliverySupplyChainEvent><ram:OccurrenceDateTime><udt:DateTimeString format="102">${ymd(sp.to)}</udt:DateTimeString></ram:OccurrenceDateTime></ram:ActualDeliverySupplyChainEvent>
    </ram:ApplicableHeaderTradeDelivery>
    <ram:ApplicableHeaderTradeSettlement>
      <ram:PaymentReference>${esc(i.number)}</ram:PaymentReference>
      <ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>${
        i.seller.iban
          ? `
      <ram:SpecifiedTradeSettlementPaymentMeans>
        <ram:TypeCode>58</ram:TypeCode>
        <ram:PayeePartyCreditorFinancialAccount><ram:IBANID>${esc(i.seller.iban.replace(/\s/g, ""))}</ram:IBANID></ram:PayeePartyCreditorFinancialAccount>
      </ram:SpecifiedTradeSettlementPaymentMeans>`
          : ""
      }
      <ram:ApplicableTradeTax>
        <ram:CalculatedAmount>${amt(a.vatCents)}</ram:CalculatedAmount>
        <ram:TypeCode>VAT</ram:TypeCode>${note ? `\n        <ram:ExemptionReason>${esc(note.de)}</ram:ExemptionReason>` : ""}
        <ram:BasisAmount>${amt(a.netCents)}</ram:BasisAmount>
        <ram:CategoryCode>${cat}</ram:CategoryCode>
        <ram:RateApplicablePercent>${cat === "S" ? i.vatRatePct : 0}</ram:RateApplicablePercent>
      </ram:ApplicableTradeTax>
      <ram:BillingSpecifiedPeriod>
        <ram:StartDateTime><udt:DateTimeString format="102">${ymd(sp.from)}</udt:DateTimeString></ram:StartDateTime>
        <ram:EndDateTime><udt:DateTimeString format="102">${ymd(sp.to)}</udt:DateTimeString></ram:EndDateTime>
      </ram:BillingSpecifiedPeriod>${
        i.dueAt
          ? `
      <ram:SpecifiedTradePaymentTerms><ram:DueDateDateTime><udt:DateTimeString format="102">${ymd(i.dueAt)}</udt:DateTimeString></ram:DueDateDateTime></ram:SpecifiedTradePaymentTerms>`
          : ""
      }
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:LineTotalAmount>${amt(a.netCents)}</ram:LineTotalAmount>
        <ram:TaxBasisTotalAmount>${amt(a.netCents)}</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount currencyID="EUR">${amt(a.vatCents)}</ram:TaxTotalAmount>
        <ram:GrandTotalAmount>${amt(a.grossCents)}</ram:GrandTotalAmount>
        <ram:DuePayableAmount>${amt(a.grossCents)}</ram:DuePayableAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>${
        i.precedingNumber
          ? `
      <ram:InvoiceReferencedDocument><ram:IssuerAssignedID>${esc(i.precedingNumber)}</ram:IssuerAssignedID></ram:InvoiceReferencedDocument>`
          : ""
      }
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>
`;
}
