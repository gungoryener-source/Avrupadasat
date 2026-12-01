/**
 * Rapor kuralları (tek kaynak): servis düzeyi (SLA) hedefleri ve ölçümü, iş günü, alacak
 * yaşlandırma, aylık yinelenen gelir (MRR). Hedefler karar belgesindeki SLA taslağından (K0-3);
 * TODO(verify): partner depo sözleşmesiyle kesinleşecek.
 */
import { CUTOFF_HOUR, CUTOFF_TZ, nextCutoff } from "./fulfillment";
import type { PackageCode } from "./pricing";
import { monthlyFee } from "./subscription";

export const SLA_TARGETS = {
  /** Depoya varıştan mal kabul tamamlanana kadar, iş günü */
  receivingBusinessDays: 2,
  /** Kesimden önce gelen siparişin aynı gün kargoya verilme oranı, % */
  sameDayShipPct: 95,
  /** İadenin depoya ulaşmasından işlenmesine kadar, iş günü */
  returnBusinessDays: 3,
} as const;

/** İki an arasındaki iş günü (Pzt–Cum; tatiller TODO(verify)), kesirli */
export function businessDaysBetween(a: Date, b: Date): number {
  if (b.getTime() <= a.getTime()) return 0;
  let ms = 0;
  let t = a.getTime();
  while (t < b.getTime()) {
    const dayEnd = Date.UTC(
      new Date(t).getUTCFullYear(),
      new Date(t).getUTCMonth(),
      new Date(t).getUTCDate() + 1,
    );
    const end = Math.min(dayEnd, b.getTime());
    const wd = new Date(t).getUTCDay();
    if (wd !== 0 && wd !== 6) ms += end - t;
    t = end;
  }
  return Math.round((ms / 86_400_000) * 10) / 10;
}

/**
 * Siparişin gönderilmesi gereken son an: siparişten sonraki ilk kesimin günü bitene kadar
 * (14:00 kesiminden önce gelen aynı gün, sonra gelen ertesi iş günü).
 */
export function shipDeadline(orderedAt: Date): Date {
  const c = nextCutoff(orderedAt);
  // Kesim günü Berlin'de gece yarısına kadar
  return new Date(c.getTime() + (24 - CUTOFF_HOUR) * 3600_000);
}

export function shippedOnTime(orderedAt: Date, shippedAt: Date): boolean {
  return shippedAt.getTime() <= shipDeadline(orderedAt).getTime();
}

export { CUTOFF_TZ };

export type SlaInput = {
  receipts: { arrivedAt: Date; receivedAt: Date }[];
  orders: { orderedAt: Date; shippedAt: Date }[];
  returns: { arrivedAt: Date; processedAt: Date }[];
};

export type SlaResult = {
  receiving: { count: number; avgDays: number | null; withinPct: number | null };
  shipping: { count: number; onTimePct: number | null };
  returns: { count: number; avgDays: number | null; withinPct: number | null };
};

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const avg = (xs: number[]) =>
  xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null;

export function slaMetrics(i: SlaInput): SlaResult {
  const rd = i.receipts.map((r) => businessDaysBetween(r.arrivedAt, r.receivedAt));
  const qd = i.returns.map((r) => businessDaysBetween(r.arrivedAt, r.processedAt));
  return {
    receiving: {
      count: rd.length,
      avgDays: avg(rd),
      withinPct: pct(rd.filter((d) => d <= SLA_TARGETS.receivingBusinessDays).length, rd.length),
    },
    shipping: {
      count: i.orders.length,
      onTimePct: pct(
        i.orders.filter((o) => shippedOnTime(o.orderedAt, o.shippedAt)).length,
        i.orders.length,
      ),
    },
    returns: {
      count: qd.length,
      avgDays: avg(qd),
      withinPct: pct(qd.filter((d) => d <= SLA_TARGETS.returnBusinessDays).length, qd.length),
    },
  };
}

/* ───────────── Finans ───────────── */

export const AGING_BUCKETS = ["not_due", "d1_30", "d31_60", "d61_90", "d90p"] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];
export const AGING_LABEL: Record<AgingBucket, string> = {
  not_due: "Vadesi gelmedi",
  d1_30: "1–30 gün",
  d31_60: "31–60 gün",
  d61_90: "61–90 gün",
  d90p: "90+ gün",
};

export function agingBucket(dueAt: Date | null, now = new Date()): AgingBucket {
  if (!dueAt || dueAt.getTime() >= now.getTime()) return "not_due";
  const days = Math.floor((now.getTime() - dueAt.getTime()) / 86_400_000);
  if (days <= 30) return "d1_30";
  if (days <= 60) return "d31_60";
  if (days <= 90) return "d61_90";
  return "d90p";
}

/** MRR: bugün geçerli paketlerin aylık sabit ücreti (kullanım bedelleri hariç), cent */
export function mrr(tenants: { packageCode: PackageCode | null; palletsInUse: number }[]): number {
  return tenants.reduce(
    (s, t) => s + (t.packageCode ? monthlyFee(t.packageCode, t.palletsInUse) : 0),
    0,
  );
}

/** Fatura kalem kodlarının rapor grubu */
export const COST_GROUP: Record<string, string> = {
  SUB: "Paket ücreti",
  STORAGE: "Depolama",
  INBOUND: "Mal kabul",
  PICKPACK: "Sipariş işleme",
  PREFBA: "FBA hazırlık",
  RETURNS: "İade işleme",
  DISB: "Yansıtılan masraf (kargo vb.)",
};
