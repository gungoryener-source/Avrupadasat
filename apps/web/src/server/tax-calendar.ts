/**
 * Otomatik beyan takvimi — USt-IdNr. girilip kayıt tamamlanınca oluşur.
 * BİLGİLENDİRME AMAÇLIDIR; beyanları vergi danışmanı iş ortağı verir.
 * TODO(verify): son tarih kuralları (ertesi ayın 10'u, ZM ayın 25'i, yıllık beyan 31 Temmuz),
 * hafta sonu/tatil kaydırması ve süre uzatımı (Dauerfristverlängerung) vergi danışmanıyla teyit edilecek.
 */
import { forTenant } from "@avrupadasat/db";
import { db } from "./db";
import { notifyTenant } from "./notifications";

export type VatFrequency = "MONTHLY" | "QUARTERLY";
export type ScheduleItem = { kind: string; period: string; dueAt: Date };

const pad = (n: number) => String(n).padStart(2, "0");
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d, 12));

/** Önümüzdeki 12 ayın beyanları (bu aydan başlayarak) */
export function buildTaxSchedule(
  from: Date,
  o: { frequency: VatFrequency; intraEuSupplies: boolean },
): ScheduleItem[] {
  const out: ScheduleItem[] = [];
  const y0 = from.getUTCFullYear();
  const m0 = from.getUTCMonth();
  if (o.frequency === "MONTHLY") {
    for (let i = 0; i < 12; i++) {
      const y = y0 + Math.floor((m0 + i) / 12);
      const m = (m0 + i) % 12;
      out.push({ kind: "UST_VA", period: `${y}-${pad(m + 1)}`, dueAt: utc(y, m + 1, 10) });
    }
  } else {
    const q0 = Math.floor(m0 / 3);
    for (let i = 0; i < 4; i++) {
      const y = y0 + Math.floor((q0 + i) / 4);
      const q = (q0 + i) % 4;
      out.push({ kind: "UST_VA", period: `${y}-Q${q + 1}`, dueAt: utc(y, q * 3 + 3, 10) });
    }
  }
  if (o.intraEuSupplies)
    for (let i = 0; i < 12; i++) {
      const y = y0 + Math.floor((m0 + i) / 12);
      const m = (m0 + i) % 12;
      out.push({ kind: "ZM", period: `${y}-${pad(m + 1)}`, dueAt: utc(y, m + 1, 25) });
    }
  out.push({ kind: "UST_JAHR", period: String(y0), dueAt: utc(y0 + 1, 6, 31) });
  return out.sort((a, b) => +a.dueAt - +b.dueAt);
}

/**
 * Takvimi oluşturur (yalnız eksik satırlar; mevcut beyanlara dokunmaz). USt-IdNr. yoksa oluşturmaz.
 * Döner: eklenen satır sayısı.
 */
export async function generateTaxCalendar(tenantId: string, now = new Date()) {
  const t = await db().tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: { vatId: true, vatFrequency: true, intraEuSupplies: true },
  });
  if (!t.vatId) return { ok: false as const, error: "USt-IdNr. girilmeden takvim oluşturulamaz" };
  const items = buildTaxSchedule(now, {
    frequency: t.vatFrequency === "QUARTERLY" ? "QUARTERLY" : "MONTHLY",
    intraEuSupplies: t.intraEuSupplies,
  });
  const r = await db().taxFiling.createMany({
    data: items.map((x) => ({ tenantId, ...x, note: "Otomatik takvim" })),
    skipDuplicates: true,
  });
  if (r.count > 0) {
    const first = await forTenant(db(), tenantId).taxFiling.findFirst({
      where: { status: { not: "COMPLETED" } },
      orderBy: { dueAt: "asc" },
    });
    await notifyTenant(tenantId, {
      type: "tax",
      title: "Beyan takviminiz hazırlandı",
      body: first ? `İlk son tarih: ${first.dueAt.toLocaleDateString("tr-TR")}` : undefined,
      href: "/panel/vergi",
    });
  }
  return { ok: true as const, added: r.count };
}
