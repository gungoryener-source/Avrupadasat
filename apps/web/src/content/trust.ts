/**
 * Güven unsurları (CLAUDE.md § 7b, 7c) — YALNIZ GERÇEK VE İZİNLİ içerik.
 * Listeler bilerek boş: ekip, iş ortağı avukat/Steuerberater ve vaka çalışmaları yazılı izin
 * alındıkça eklenir. Boşken sitede ilgili bölüm ve /basari-hikayeleri sayfası görünmez.
 * Uydurma isim, yorum, istatistik, logo veya sertifika eklenmez (test: content/trust.test.ts).
 */

export interface Person {
  name: string;
  role: string;
  /** Yazılı izin belgesinin iç referansı (ör. "izin/2026-12-ayse.pdf") — zorunlu */
  consentRef: string;
}

export interface Partner {
  name: string;
  kind: "Rechtsanwalt" | "Steuerberater" | "Gümrük müşaviri" | "Depo";
  city: string;
  url?: string;
  consentRef: string;
}

export interface CaseStudy {
  slug: string;
  company: string;
  title: string;
  /** Ölçülebilir sonuçlar yalnız müşterinin onayladığı gerçek verilerle */
  results: string[];
  story: string;
  consentRef: string;
  /** Müşterinin metni onayladığı tarih (YYYY-AA-GG) */
  approvedOn: string;
}

export const team: Person[] = [];
export const partners: Partner[] = [];
export const caseStudies: CaseStudy[] = [];

/** Kanıt sayıları (m², müşteri sayısı): yalnız gerçek veriden; boşsa gösterilmez */
export const proofStats: { label: string; value: string; source: string }[] = [];

export const hasTrustContent = () =>
  team.length + partners.length + caseStudies.length + proofStats.length > 0;
