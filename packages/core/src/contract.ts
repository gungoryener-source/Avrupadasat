/**
 * Teklif ve sözleşme kuralları (Faz 6c) — tek kaynak.
 * TODO(verify): avukat — sözleşme metinleri, temsil yetkisi beyanı, AVV (DSGVO Md. 28) içeriği.
 */
import {
  estimateFormation,
  PAZARA_GIRIS_SETUP_DISCOUNT_PCT,
  type CompanyForm,
  type PackageCode,
} from "./pricing";

/** Teklif geçerlilik süresi (gün) */
export const QUOTE_VALID_DAYS = 30;

/** Revizyon numarası: ilk teklif "AS-2026-0007", revizyonlar "AS-2026-0007-R2" … */
export function revisionNumber(baseNumber: string, revision: number): string {
  const root = baseNumber.replace(/-R\d+$/, "");
  return revision <= 1 ? root : `${root}-R${revision}`;
}

export const QUOTE_REJECT_REASONS = {
  PRICE: "Fiyat bütçemizi aşıyor",
  SCOPE: "Kapsam ihtiyacımıza uymuyor",
  TIMING: "Şu an zamanı değil",
  COMPETITOR: "Başka bir sağlayıcıyla çalışacağız",
  OTHER: "Diğer",
} as const;
export type QuoteRejectReason = keyof typeof QUOTE_REJECT_REASONS;

/** Teklif reddi → talep kayıp nedeni eşlemesi (core/sales LOST_REASONS) */
export const REJECT_TO_LOST: Record<QuoteRejectReason, string> = {
  PRICE: "PRICE",
  SCOPE: "NOT_ELIGIBLE",
  TIMING: "NOT_READY",
  COMPETITOR: "COMPETITOR",
  OTHER: "OTHER",
};

export interface QuoteScope {
  included: string[];
  excluded: string[];
  /** Kuruluşta üçüncü taraf masrafları (noter, sicil) — tahmini aralık, teklif tutarına dahil değil */
  formationFees: { minCents: number; maxCents: number; capitalNote: string } | null;
}

/** Teklifte "dahil olan / olmayan" listesi; site, teklif sayfası ve PDF aynı listeyi gösterir */
export function quoteScope(pkg: PackageCode, form: CompanyForm): QuoteScope {
  const included: string[] = [];
  if (form !== "NONE")
    included.push(
      "Şirket kuruluş koordinasyonu: vekâletname ve apostil rehberliği, noter randevusu, ticaret sicili, vergi kaydı takibi",
    );
  if (pkg === "PAZARA_GIRIS" && form !== "NONE")
    included.push(
      `Pazara Giriş paketine özel kuruluş indirimi (%${PAZARA_GIRIS_SETUP_DISCOUNT_PCT})`,
    );
  if (pkg !== "BASLANGIC")
    included.push(
      "Sanal ofis ve posta karşılama",
      "Muhasebe koordinasyonu (Steuerberater ile)",
      "Stok, sevkiyat, sipariş ve fatura takip yazılımı (müşteri paneli)",
    );
  if (pkg === "PAZARA_GIRIS")
    included.push(
      "Depo yönetimi ve mal kabul",
      "Gümrük ve nakliye takibi",
      "Amazon.de / eBay.de hesap ve listeleme yönetimi",
      "Almanca ürün sayfaları ve pazarlama desteği",
    );
  const excluded = [
    "Noter, ticaret sicili ve diğer resmî harçlar (gerçekleşen tutar faturasıyla yansıtılır)",
    "Şirket sermayesi",
    "Türkiye'de vekâletname noter ücreti ve yeminli tercüme",
    "Depolama, toplama-paketleme, iade ve kargo ücretleri (fiyat listesine göre kullanım kadar)",
    "Gümrük vergisi, ithalat KDV'si ve gümrük müşaviri ücreti",
    "Pazaryeri komisyonları ve reklam bütçesi",
    "Hukuki ve vergisel danışmanlık (lisanslı iş ortaklarınca ayrıca)",
  ];
  const formationFees =
    form === "NONE"
      ? null
      : (() => {
          const e = estimateFormation(form, pkg);
          return {
            minCents: e.thirdPartyMinCents,
            maxCents: e.thirdPartyMaxCents,
            capitalNote: e.capitalNote,
          };
        })();
  return { included, excluded, formationFees };
}

/** Onayda alınan temsil yetkisi beyanı (metin sözleşme kaydında aynen saklanır) */
export const AUTHORITY_STATEMENT =
  "Yukarıda adı geçen firmayı temsile ve bu teklifi firma adına onaylamaya yetkili olduğumu beyan ederim.";
