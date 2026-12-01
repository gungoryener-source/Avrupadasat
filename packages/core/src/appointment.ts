/**
 * Görüşme randevusu (Faz 6d): saat dilimleri, gün kuralı ve .ics dosyası — tek kaynak.
 * Saatler Almanya saatidir (Europe/Berlin); sayfada Türkiye saati de gösterilir.
 * Takvim entegrasyonu yok: ekip talebi onaylar, müşteri .ics ile takvimine ekler.
 */
import { z } from "zod";

export const APPOINTMENT_SLOTS = [
  "09:00",
  "10:00",
  "11:00",
  "13:00",
  "14:00",
  "15:00",
  "16:00",
] as const;
export const APPOINTMENT_MINUTES = 30;
export const APPOINTMENT_MAX_DAYS_AHEAD = 30;

export const APPOINTMENT_STATUS_LABEL = {
  REQUESTED: "Talep edildi",
  CONFIRMED: "Onaylandı",
  CANCELLED: "İptal",
  DONE: "Yapıldı",
} as const;

export const appointmentInput = z.object({
  name: z.string().trim().min(3).max(120),
  company: z.string().trim().min(2).max(200),
  email: z.email().max(254),
  phone: z.string().trim().min(7).max(30),
  preferredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  slot: z.enum(APPOINTMENT_SLOTS),
  topic: z.string().trim().max(1000).optional(),
  consentKvkk: z.literal(true),
});
export type AppointmentInput = z.infer<typeof appointmentInput>;

/** Berlin'in o andaki UTC farkı (dakika); yaz/kış saati dahil */
function berlinOffsetMinutes(utc: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Berlin",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(utc);
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"));
  return Math.round((asUtc - utc.getTime()) / 60_000);
}

/** "2026-12-03" + "10:00" (Berlin) → UTC Date */
export function berlinToUtc(date: string, time: string): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const [hh, mm] = time.split(":").map(Number) as [number, number];
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm));
  const off = berlinOffsetMinutes(guess);
  return new Date(guess.getTime() - off * 60_000);
}

/** Gün kuralı: hafta içi, yarından itibaren en fazla 30 gün ileri (Berlin takvimine göre) */
export function validDay(date: string, now = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const day = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date) return false;
  const wd = day.getUTCDay();
  if (wd === 0 || wd === 6) return false;
  const today = new Date(
    `${new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(now)}T12:00:00Z`,
  );
  const diff = Math.round((day.getTime() - today.getTime()) / 86_400_000);
  return diff >= 1 && diff <= APPOINTMENT_MAX_DAYS_AHEAD;
}

const icsDate = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
const icsText = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** RFC 5545 takvim dosyası (UTC zamanlı; tüm takvim uygulamaları yerel saate çevirir) */
export function buildIcs(e: {
  uid: string;
  start: Date;
  minutes?: number;
  summary: string;
  description: string;
  organizerName: string;
  now?: Date;
}): string {
  const end = new Date(e.start.getTime() + (e.minutes ?? APPOINTMENT_MINUTES) * 60_000);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${icsText(e.organizerName)}//Randevu//TR`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.uid}`,
    `DTSTAMP:${icsDate(e.now ?? new Date())}`,
    `DTSTART:${icsDate(e.start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsText(e.summary)}`,
    `DESCRIPTION:${icsText(e.description)}`,
    "STATUS:TENTATIVE",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
