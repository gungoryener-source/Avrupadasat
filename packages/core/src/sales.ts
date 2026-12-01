/**
 * Satış hattı (CRM) — tek kaynak: aşama sırası, kayıp nedenleri, rapor süresi, huni hesabı.
 * Web (ekip paneli, raporlar) ve worker aynı kuralları buradan okur.
 */

export const LEAD_STAGES = [
  "NEW",
  "CONTACTED",
  "REPORT_IN_PROGRESS",
  "REPORT_SENT",
  "QUOTED",
  "WON",
  "LOST",
] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export const LEAD_STAGE_LABEL: Record<LeadStage, string> = {
  NEW: "Yeni",
  CONTACTED: "Görüşme",
  REPORT_IN_PROGRESS: "Rapor hazırlanıyor",
  REPORT_SENT: "Rapor gönderildi",
  QUOTED: "Teklif verildi",
  WON: "Kazanıldı",
  LOST: "Kaybedildi",
};

export const CLOSED_STAGES: readonly LeadStage[] = ["WON", "LOST"];
export const isClosed = (s: LeadStage) => CLOSED_STAGES.includes(s);

/** Kaybedilme nedenleri: "Kaybedildi" seçilirken biri zorunlu */
export const LOST_REASONS = {
  PRICE: "Fiyat yüksek bulundu",
  COMPETITOR: "Rakibi seçti",
  NOT_READY: "Henüz hazır değil / ertelendi",
  NOT_ELIGIBLE: "Ürün veya firma uygun değil",
  NO_RESPONSE: "Yanıt alınamadı",
  DIY: "Kendi başına yapacak",
  OTHER: "Diğer",
} as const;
export type LostReason = keyof typeof LOST_REASONS;
export const LOST_REASON_CODES = Object.keys(LOST_REASONS) as LostReason[];

/** Ücretsiz uygunluk raporu hedef süresi (e-postada ve sitede vaat edilen) */
export const REPORT_SLA_HOURS = 48;
/** Süre bitimine bu kadar kala "yaklaşıyor" uyarısı */
export const REPORT_SLA_WARN_HOURS = 12;

const HOUR = 3_600_000;

export function reportDueAt(createdAt: Date): Date {
  return new Date(createdAt.getTime() + REPORT_SLA_HOURS * HOUR);
}

/** Raporu bekleyen aşamalar: bu aşamalardaki talepte sayaç işler */
export const AWAITING_REPORT: readonly LeadStage[] = ["NEW", "CONTACTED", "REPORT_IN_PROGRESS"];

export type SlaState = "ok" | "soon" | "late" | "done";

export function reportSla(
  stage: LeadStage,
  dueAt: Date | null,
  now = new Date(),
): { state: SlaState; hoursLeft: number | null } {
  if (!AWAITING_REPORT.includes(stage) || !dueAt) return { state: "done", hoursLeft: null };
  const hoursLeft = Math.floor((dueAt.getTime() - now.getTime()) / HOUR);
  if (dueAt.getTime() <= now.getTime()) return { state: "late", hoursLeft };
  return { state: hoursLeft < REPORT_SLA_WARN_HOURS ? "soon" : "ok", hoursLeft };
}

/** "3 sa", "2 g 4 sa" — aşamada geçen süre gösterimi */
export function formatDuration(ms: number): string {
  const h = Math.max(0, Math.floor(ms / HOUR));
  if (h < 24) return `${h} sa`;
  const d = Math.floor(h / 24);
  const r = h % 24;
  return r ? `${d} g ${r} sa` : `${d} g`;
}

/**
 * Aşama geçişi kuralı. Geri dönüş serbest (yanlış tıklama düzeltilir); kapanmış bir talep
 * yalnız açık bir aşamaya yeniden açılabilir. LOST için neden zorunlu.
 */
export function validateTransition(
  to: LeadStage,
  lostReason: string | null | undefined,
): { ok: true } | { ok: false; error: string } {
  if (to === "LOST" && !(lostReason && lostReason in LOST_REASONS))
    return { ok: false, error: "Kaybedilme nedeni seçin" };
  return { ok: true };
}

/* ───────────── Huni raporu ───────────── */

export interface FunnelLead {
  createdAt: Date;
  status: LeadStage;
  /** Kazanılma/kaybedilme anı (yoksa kapanmamış) */
  closedAt: Date | null;
  lostReason: string | null;
  source: string;
  campaign: string | null;
  /** Reklam sayfası A/B varyantı ("slug:a"); yoksa null */
  variant?: string | null;
  /** Bu talebin geçtiği aşamalar (geçmişten); mevcut aşama dahil */
  reached: ReadonlySet<LeadStage>;
}

export interface FunnelRow {
  key: string;
  leads: number;
  reports: number;
  quotes: number;
  won: number;
  lost: number;
  /** yüzde (0–100), lead → kazanılan */
  winRatePct: number;
}

export interface FunnelReport {
  total: FunnelRow;
  bySource: FunnelRow[];
  byCampaign: FunnelRow[];
  /** Reklam sayfası varyantına göre (A/B karşılaştırması) */
  byVariant: FunnelRow[];
  /** Kazanılanlarda talep → kazanılma ortalaması (gün, 1 ondalık) */
  avgDaysToWin: number | null;
  lostReasons: { code: string; label: string; count: number }[];
  /** Aşamalar arası dönüşüm (yüzde): talep→rapor, rapor→teklif, teklif→kazanılan */
  conversion: { leadToReport: number; reportToQuote: number; quoteToWon: number };
}

const REPORT_REACHED: LeadStage[] = ["REPORT_SENT", "QUOTED", "WON"];
const QUOTE_REACHED: LeadStage[] = ["QUOTED", "WON"];

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

function row(key: string, leads: FunnelLead[]): FunnelRow {
  const has = (l: FunnelLead, any: LeadStage[]) => any.some((s) => l.reached.has(s));
  const won = leads.filter((l) => l.status === "WON").length;
  return {
    key,
    leads: leads.length,
    reports: leads.filter((l) => has(l, REPORT_REACHED)).length,
    quotes: leads.filter((l) => has(l, QUOTE_REACHED)).length,
    won,
    lost: leads.filter((l) => l.status === "LOST").length,
    winRatePct: pct(won, leads.length),
  };
}

function groupRows(leads: FunnelLead[], keyOf: (l: FunnelLead) => string): FunnelRow[] {
  const m = new Map<string, FunnelLead[]>();
  for (const l of leads) {
    const k = keyOf(l);
    m.set(k, [...(m.get(k) ?? []), l]);
  }
  return [...m.entries()].map(([k, v]) => row(k, v)).sort((a, b) => b.leads - a.leads);
}

export function funnel(leads: FunnelLead[]): FunnelReport {
  const total = row("Toplam", leads);
  const wins = leads.filter((l) => l.status === "WON" && l.closedAt);
  const avg = wins.length
    ? Math.round(
        (wins.reduce((s, l) => s + (l.closedAt!.getTime() - l.createdAt.getTime()), 0) /
          wins.length /
          (24 * HOUR)) *
          10,
      ) / 10
    : null;
  const reasons = new Map<string, number>();
  for (const l of leads)
    if (l.status === "LOST")
      reasons.set(l.lostReason ?? "OTHER", (reasons.get(l.lostReason ?? "OTHER") ?? 0) + 1);
  return {
    total,
    bySource: groupRows(leads, (l) => l.source),
    byCampaign: groupRows(
      leads.filter((l) => l.campaign),
      (l) => l.campaign!,
    ),
    byVariant: groupRows(
      leads.filter((l) => l.variant),
      (l) => l.variant!,
    ).sort((a, b) => a.key.localeCompare(b.key)),
    avgDaysToWin: avg,
    lostReasons: [...reasons.entries()]
      .map(([code, count]) => ({
        code,
        label: LOST_REASONS[code as LostReason] ?? code,
        count,
      }))
      .sort((a, b) => b.count - a.count),
    conversion: {
      leadToReport: pct(total.reports, total.leads),
      reportToQuote: pct(total.quotes, total.reports),
      quoteToWon: pct(total.won, total.quotes),
    },
  };
}

/** Talebin kaynağı: gclid → Google Ads, yoksa utm_source, yoksa doğrudan */
export function leadSource(attr: { gclid?: string; fbclid?: string; utmSource?: string }): string {
  if (attr.gclid) return "Google Ads";
  if (attr.fbclid) return "Meta";
  return attr.utmSource?.trim() || "Doğrudan";
}
