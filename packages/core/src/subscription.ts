/**
 * Abonelik ve tahsilat kuralları (tek kaynak): dönem içi paket dilimleri ve kıst (gün bazlı)
 * aylık ücret, fesih tarihi, vadesi geçen fatura için hatırlatma kademeleri.
 */
import { packages, type PackageCode } from "./pricing";

const DAY = 86_400_000;
const utcDay = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

export type SubscriptionSpan = {
  packageCode: PackageCode | null;
  /** Dahil */
  startsOn: Date;
  /** Hariç (null: süresiz) */
  endsOn: Date | null;
};

export type PeriodSegment = { packageCode: PackageCode; days: number; periodDays: number };

/** Dönemin [from, to) aralığına düşen paket dilimleri ve gün sayıları */
export function periodSegments(spans: SubscriptionSpan[], from: Date, to: Date): PeriodSegment[] {
  const periodDays = Math.round((utcDay(to) - utcDay(from)) / DAY);
  const out = new Map<PackageCode, number>();
  for (const s of spans) {
    if (!s.packageCode) continue;
    const a = Math.max(utcDay(s.startsOn), utcDay(from));
    const b = Math.min(s.endsOn ? utcDay(s.endsOn) : Infinity, utcDay(to));
    const days = Math.round((b - a) / DAY);
    if (days > 0) out.set(s.packageCode, (out.get(s.packageCode) ?? 0) + days);
  }
  return [...out].map(([packageCode, days]) => ({ packageCode, days, periodDays }));
}

/** Aylık ücret (cent); tek seferlik paketin aylık ücreti yok */
export function monthlyFee(code: PackageCode, pallets: number): number {
  if (code === "OPERASYON") return packages.OPERASYON.monthly;
  if (code === "PAZARA_GIRIS")
    return pallets >= packages.PAZARA_GIRIS.largeFromPallets
      ? packages.PAZARA_GIRIS.monthlyLarge
      : packages.PAZARA_GIRIS.monthly;
  return 0;
}

/** Kıst: aylık ücret × gün / dönem günü (cent'e yuvarlanır) */
export function prorate(monthlyCents: number, days: number, periodDays: number): number {
  if (days >= periodDays) return monthlyCents;
  return Math.round((monthlyCents * days) / periodDays);
}

/**
 * Fesih: bildirimden itibaren `noticeMonths` ay sonra gelen ay sonunda biter (dönüş: bitişten
 * sonraki ilk gün, hariç sınır). 1 Aralık + 1 ay → 31 Ocak'ta biter (1 Şubat döner).
 * TODO(verify): fesih süresi sözleşme (AGB) ile aynı olmalı; panel "1 ay önceden" diyor.
 */
export const NOTICE_MONTHS = 1;
export function cancellationEnd(requestedAt: Date, noticeMonths = NOTICE_MONTHS): Date {
  const y = requestedAt.getUTCFullYear();
  const m = requestedAt.getUTCMonth();
  const d = requestedAt.getUTCDate();
  // Bildirim + süre; o tarihin bulunduğu ayın sonu
  const due = new Date(Date.UTC(y, m + noticeMonths, d));
  return new Date(Date.UTC(due.getUTCFullYear(), due.getUTCMonth() + 1, 1));
}

/** Paket değişikliği yürürlük tarihi: yükseltme hemen (bugün), düşürme ay başı */
export function changeEffectiveOn(
  from: PackageCode | null,
  to: PackageCode | null,
  now = new Date(),
): Date {
  const today = new Date(utcDay(now));
  const rank = (c: PackageCode | null) => (c ? packageRank[c] : -1);
  return rank(to) > rank(from)
    ? today
    : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}
const packageRank: Record<PackageCode, number> = { BASLANGIC: 0, OPERASYON: 1, PAZARA_GIRIS: 2 };

/* ───────────── Hatırlatma (Mahnung) ───────────── */

export type ReminderLevel = 0 | 1 | 2 | 3;

/** Vadeden sonra gün eşikleri: 1 nazik hatırlatma, 2 birinci ihtar, 3 ikinci (son) ihtar */
export const REMINDER_DAYS: Record<Exclude<ReminderLevel, 0>, number> = { 1: 3, 2: 14, 3: 28 };

export const REMINDER_LABEL: Record<ReminderLevel, string> = {
  0: "—",
  1: "Hatırlatma",
  2: "1. ihtar",
  3: "2. ihtar (son)",
};

/** Bugün itibarıyla olması gereken kademe */
export function dueReminderLevel(dueAt: Date | null, now = new Date()): ReminderLevel {
  if (!dueAt) return 0;
  const days = Math.floor((utcDay(now) - utcDay(dueAt)) / DAY);
  if (days >= REMINDER_DAYS[3]) return 3;
  if (days >= REMINDER_DAYS[2]) return 2;
  if (days >= REMINDER_DAYS[1]) return 1;
  return 0;
}

export function daysOverdue(dueAt: Date | null, now = new Date()): number {
  if (!dueAt) return 0;
  return Math.max(0, Math.floor((utcDay(now) - utcDay(dueAt)) / DAY));
}
