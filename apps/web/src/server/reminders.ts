/**
 * Hatırlatmalar (cron: /api/cron/hatirlatmalar). Her kayıt için bir kez bildirim üretir
 * (remindedAt alanı); belgelerde son 30 gün içinde aynı başlıkla tekrar gönderilmez.
 */
import { db } from "./db";
import { AWAITING_REPORT, LEAD_STAGE_LABEL } from "@avrupadasat/core/sales";
import { remindOverdueDropship } from "./dropship";
import { notifyStaff, notifyTenant, notifyUsers } from "./notifications";
import { TAX_KIND_LABEL } from "./company";

const DAY = 86400_000;

export async function runReminders(now = new Date()) {
  let sent = 0;

  // Görevler: 2 gün içinde son tarihi gelen, tamamlanmamış
  const tasks = await db().task.findMany({
    where: {
      status: { not: "COMPLETED" },
      dueAt: { lte: new Date(+now + 2 * DAY) },
      remindedAt: null,
    },
    take: 500,
  });
  for (const t of tasks) {
    if (t.assigneeId)
      await notifyUsers([t.assigneeId], {
        type: "deadline",
        tenantId: t.tenantId,
        title: `Son tarih yaklaşıyor: ${t.title}`,
        href: `/admin/gorevler?id=${t.id}`,
      });
    if (t.customerVisible && t.customerAction)
      await notifyTenant(t.tenantId, {
        type: "deadline",
        title: `Son tarih yaklaşıyor: ${t.title}`,
        href: "/panel/gorevler",
        email: true,
      });
    await db().task.update({ where: { id: t.id }, data: { remindedAt: now } });
    sent++;
  }

  // Vergi takvimi: 5 gün içinde
  const filings = await db().taxFiling.findMany({
    where: {
      status: { not: "COMPLETED" },
      dueAt: { lte: new Date(+now + 5 * DAY) },
      remindedAt: null,
    },
    take: 500,
  });
  for (const f of filings) {
    await notifyTenant(f.tenantId, {
      type: "deadline",
      title: `${TAX_KIND_LABEL[f.kind] ?? f.kind} ${f.period}: son tarih ${f.dueAt.toLocaleDateString("tr-TR")}`,
      href: "/panel/vergi",
      email: true,
    });
    await db().taxFiling.update({ where: { id: f.id }, data: { remindedAt: now } });
    sent++;
  }

  // Belgeler: 30 gün içinde süresi dolan, onaylı
  const docs = await db().document.findMany({
    where: {
      review: "APPROVED",
      internal: false,
      expiresAt: { gte: now, lte: new Date(+now + 30 * DAY) },
    },
    take: 500,
  });
  for (const d of docs) {
    const title = `Belgenin süresi doluyor: ${d.filename}`;
    const dup = await db().notification.findFirst({
      where: { tenantId: d.tenantId, title, createdAt: { gte: new Date(+now - 30 * DAY) } },
    });
    if (dup) continue;
    await notifyTenant(d.tenantId, {
      type: "document",
      title,
      href: "/panel/belgeler",
      email: true,
    });
    sent++;
  }

  // Düşük stok
  const low = await db().$queryRaw<{ id: string; tenantId: string; sku: string; name: string }[]>`
    SELECT id, "tenantId", sku, name FROM "StockItem"
    WHERE "lowStockAt" IS NOT NULL AND quantity - reserved <= "lowStockAt"`;
  for (const s of low) {
    const title = `Düşük stok: ${s.sku} ${s.name}`;
    const dup = await db().notification.findFirst({
      where: { tenantId: s.tenantId, title, createdAt: { gte: new Date(+now - 7 * DAY) } },
    });
    if (dup) continue;
    await notifyTenant(s.tenantId, { type: "stock", title, href: "/panel/stok" });
    sent++;
  }
  sent += await runLeadReminders(now);
  sent += await remindOverdueDropship(now);
  return { sent };
}

/** Satış hattında açık kalan aşama süresi (gün): bu kadar hareketsiz kalan talep hatırlatılır */
export const LEAD_STALE_DAYS = 7;

/**
 * Satış hattı hatırlatmaları:
 * - 48 saatlik rapor süresi geçen talepler: sorumluya (yoksa lead.write yetkililerine) e-postalı
 *   bildirim, talep başına bir kez (overdueNotifiedAt).
 * - Rapor gönderilmiş/teklif verilmiş ve 7 gündür aynı aşamada duran talepler: sorumluya
 *   haftada en fazla bir bildirim.
 */
export async function runLeadReminders(now = new Date()) {
  let sent = 0;
  const overdue = await db().lead.findMany({
    where: {
      status: { in: [...AWAITING_REPORT] },
      reportDueAt: { lt: now },
      overdueNotifiedAt: null,
    },
    take: 500,
  });
  for (const l of overdue) {
    const n = {
      type: "lead",
      title: `Uygunluk raporu gecikti: ${l.companyName}`,
      body: "48 saatlik rapor süresi doldu. Talebe sorumlu atayın veya raporu tamamlayın.",
      href: `/admin/talepler/${l.id}`,
      email: true,
    };
    if (l.assigneeId) await notifyUsers([l.assigneeId], n);
    else await notifyStaff("lead.write", n);
    await db().lead.update({ where: { id: l.id }, data: { overdueNotifiedAt: now } });
    sent++;
  }

  const stale = await db().lead.findMany({
    where: {
      status: { in: ["REPORT_SENT", "QUOTED"] },
      assigneeId: { not: null },
      stageChangedAt: { lt: new Date(+now - LEAD_STALE_DAYS * DAY) },
    },
    take: 500,
  });
  for (const l of stale) {
    const title = `Talep ${LEAD_STALE_DAYS} gündür "${LEAD_STAGE_LABEL[l.status]}" aşamasında: ${l.companyName}`;
    const dup = await db().notification.findFirst({
      where: { userId: l.assigneeId!, title, createdAt: { gte: new Date(+now - 7 * DAY) } },
    });
    if (dup) continue;
    await notifyUsers([l.assigneeId!], { type: "lead", title, href: `/admin/talepler/${l.id}` });
    sent++;
  }
  return sent;
}
