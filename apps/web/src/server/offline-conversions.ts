/**
 * Google Ads çevrimdışı dönüşüm içe aktarımı (CSV). Teklif ve rapor sayfalarında ölçüm etiketi
 * yüklenmez (adresteki token sızmasın); kazanılan müşteriler gclid ile buradan aktarılır.
 * Yalnız gclid'i olan talepler (gclid, kullanıcının reklam tıklamasından URL ile gelir).
 * TODO(verify): Google Ads'te dönüşüm işlemi adı ve değer politikası (ilk yıl değeri).
 */
import { db } from "./db";

export const DEFAULT_CONVERSION_NAMES = {
  won: "Kazanilan musteri",
  report: "Uygunluk raporu gonderildi",
} as const;
export type OfflineKind = keyof typeof DEFAULT_CONVERSION_NAMES;

const ts = (d: Date) => `${d.toISOString().slice(0, 19).replace("T", " ")}+00:00`;

export async function offlineConversions(kind: OfflineKind, days: number, now = new Date()) {
  const since = new Date(now.getTime() - days * 86_400_000);
  const name =
    (kind === "won"
      ? process.env.GOOGLE_ADS_CONVERSION_WON
      : process.env.GOOGLE_ADS_CONVERSION_REPORT) || DEFAULT_CONVERSION_NAMES[kind];
  const changes = await db().leadStageChange.findMany({
    where: { toStatus: kind === "won" ? "WON" : "REPORT_SENT", at: { gte: since } },
    orderBy: { at: "asc" },
    include: {
      lead: {
        select: {
          id: true,
          attribution: true,
          quotes: {
            where: { status: "ACCEPTED" },
            select: { oneTimeCents: true, monthlyCents: true },
          },
        },
      },
    },
  });
  const seen = new Set<string>();
  const rows: string[][] = [];
  for (const c of changes) {
    const gclid = (c.lead.attribution as { gclid?: string } | null)?.gclid;
    if (!gclid || seen.has(c.lead.id)) continue;
    seen.add(c.lead.id);
    const q = c.lead.quotes[0];
    // Değer: kazanılanlarda ilk yıl (tek sefer + 12 × aylık), rapor için değer yok
    const value = kind === "won" && q ? (q.oneTimeCents + 12 * q.monthlyCents) / 100 : 0;
    rows.push([gclid, name, ts(c.at), value ? value.toFixed(2) : "", value ? "EUR" : ""]);
  }
  return {
    header: [
      "Google Click ID",
      "Conversion Name",
      "Conversion Time",
      "Conversion Value",
      "Conversion Currency",
    ],
    rows,
  };
}

/** Google Ads yükleme biçimi: virgülle ayrılmış, BOM'suz UTF-8 (Excel'in ";" biçimi kabul edilmez) */
export function googleAdsCsv(header: string[], rows: string[][]): string {
  const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
