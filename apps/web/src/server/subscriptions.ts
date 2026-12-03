/**
 * Abonelik geçmişi (SubscriptionPeriod), paket değişikliği, fesih ve tahsilat (hatırlatma,
 * bekletme). Tenant.packageCode "bugün geçerli paket"in kısayoludur; tek yazarı bu modüldür.
 */
import { packages, type PackageCode } from "@avrupadasat/core/pricing";
import { can, canAccessTenant, type Actor } from "@avrupadasat/core/roles";
import {
  cancellationEnd,
  changeEffectiveOn,
  daysOverdue,
  dueReminderLevel,
  REMINDER_LABEL,
  type ReminderLevel,
} from "@avrupadasat/core/subscription";
import type { Prisma } from "@avrupadasat/db";
import { audit } from "./audit";
import { invoiceAmounts } from "./billing";
import { db } from "./db";
import { notifyStaff, notifyTenant } from "./notifications";
import { emit } from "./outbox";

type Tx = Prisma.TransactionClient;
type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const DAY = 86_400_000;
const today = (now = new Date()) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

export async function spansFor(tenantId: string) {
  return db().subscriptionPeriod.findMany({
    where: { tenantId },
    orderBy: { startsOn: "asc" },
  });
}

/** Bugünü kapsayan dilimin paketi */
function currentCode(
  spans: { packageCode: PackageCode | null; startsOn: Date; endsOn: Date | null }[],
  now = new Date(),
): PackageCode | null {
  const t = today(now).getTime();
  const s = spans.find((x) => x.startsOn.getTime() <= t && (!x.endsOn || x.endsOn.getTime() > t));
  return s?.packageCode ?? null;
}

/**
 * `effectiveOn` gününden itibaren paketi `code` yapar: o günden sonraki dilimler silinir, açık
 * dilim o gün kapanır, yeni dilim açılır (code null ise yalnız kapanır = abonelik biter).
 */
export async function setPackageFrom(
  tx: Tx,
  tenantId: string,
  code: PackageCode | null,
  effectiveOn: Date,
  actorUserId: string | null,
  note?: string,
) {
  const eff = today(effectiveOn);
  await tx.subscriptionPeriod.deleteMany({ where: { tenantId, startsOn: { gte: eff } } });
  await tx.subscriptionPeriod.updateMany({
    where: { tenantId, startsOn: { lt: eff }, OR: [{ endsOn: null }, { endsOn: { gt: eff } }] },
    data: { endsOn: eff },
  });
  if (code)
    await tx.subscriptionPeriod.create({
      data: {
        tenantId,
        packageCode: code,
        startsOn: eff,
        note: note?.slice(0, 300) || null,
        createdById: actorUserId,
      },
    });
  const spans = await tx.subscriptionPeriod.findMany({ where: { tenantId } });
  await tx.tenant.update({ where: { id: tenantId }, data: { packageCode: currentCode(spans) } });
}

/**
 * Ekip paket değişikliği. Yükseltme hemen, düşürme ay başında yürürlüğe girer
 * (`immediate` ile hemen). Aylık ücret faturada gün bazlı kıst hesaplanır.
 */
export async function changePackage(
  actor: Actor,
  tenantId: string,
  code: PackageCode | null,
  note: string,
  opts: { immediate?: boolean; now?: Date; ip?: string | null } = {},
): Promise<R<{ effectiveOn: Date }>> {
  if (!can(actor.role, "subscription.manage") || !canAccessTenant(actor, tenantId))
    return { ok: false, error: "Yetki yok" };
  const t = await db().tenant.findUnique({ where: { id: tenantId } });
  if (!t) return { ok: false, error: "Firma bulunamadı" };
  if (t.packageCode === code) return { ok: true, effectiveOn: today(opts.now) };
  const effectiveOn = opts.immediate
    ? today(opts.now)
    : changeEffectiveOn(t.packageCode, code, opts.now);
  await db().$transaction(async (tx) => {
    await setPackageFrom(tx, tenantId, code, effectiveOn, actor.userId, note);
    await audit(
      {
        actorUserId: actor.userId,
        tenantId,
        action: "subscription.changed",
        entity: "Tenant",
        entityId: tenantId,
        meta: {
          from: t.packageCode,
          to: code,
          effectiveOn: effectiveOn.toISOString().slice(0, 10),
          note: note.slice(0, 300) || undefined,
        },
        ip: opts.ip,
      },
      tx,
    );
  });
  const when = effectiveOn.toLocaleDateString("tr-TR", { timeZone: "UTC" });
  await notifyTenant(tenantId, {
    type: "subscription",
    title: code ? `Paketiniz güncelleniyor: ${packages[code].name}` : "Paket kaydınız kaldırıldı",
    body: `Yürürlük: ${when}. Aylık ücret, o ayın faturasında gün bazlı hesaplanır.`,
    href: "/panel/abonelik",
    email: true,
  });
  return { ok: true, effectiveOn };
}

/* ───────────── Fesih ───────────── */

/** Müşteri fesih talebi (firma sahibi). Ekip onaylayınca bitiş tarihi kesinleşir. */
export async function requestCancellation(actor: Actor, reason: string, now = new Date()) {
  if (actor.role !== "CLIENT_OWNER" || !actor.tenantId)
    return { ok: false as const, error: "Yalnız firma sahibi" };
  const t = await db().tenant.findUniqueOrThrow({ where: { id: actor.tenantId } });
  if (!t.packageCode) return { ok: false as const, error: "Aktif paket yok" };
  if (t.cancelRequestedAt) return { ok: false as const, error: "Fesih talebiniz zaten alındı" };
  const end = cancellationEnd(now);
  await db().tenant.update({ where: { id: t.id }, data: { cancelRequestedAt: now } });
  await audit({
    actorUserId: actor.userId,
    tenantId: t.id,
    action: "subscription.requested",
    entity: "Tenant",
    entityId: t.id,
    meta: { cancel: true, reason: reason.slice(0, 500) },
  });
  await notifyStaff("subscription.manage", {
    type: "subscription",
    tenantId: t.id,
    title: `Fesih talebi: ${t.name} (öngörülen bitiş ${new Date(end.getTime() - DAY).toLocaleDateString("tr-TR", { timeZone: "UTC" })})`,
    href: "/admin/abonelikler",
  });
  return { ok: true as const, lastDay: new Date(end.getTime() - DAY) };
}

/** Ekip fesih onayı: abonelik, talep tarihine göre fesih süresi sonunda biter */
export async function confirmCancellation(
  actor: Actor,
  tenantId: string,
): Promise<R<{ lastDay: Date }>> {
  if (!can(actor.role, "subscription.manage") || !canAccessTenant(actor, tenantId))
    return { ok: false, error: "Yetki yok" };
  const t = await db().tenant.findUniqueOrThrow({ where: { id: tenantId } });
  if (!t.cancelRequestedAt) return { ok: false, error: "Fesih talebi yok" };
  const end = cancellationEnd(t.cancelRequestedAt);
  await db().$transaction(async (tx) => {
    await setPackageFrom(tx, tenantId, null, end, actor.userId, "Fesih");
    await tx.tenant.update({ where: { id: tenantId }, data: { cancelEffectiveOn: end } });
    await audit(
      {
        actorUserId: actor.userId,
        tenantId,
        action: "subscription.changed",
        entity: "Tenant",
        entityId: tenantId,
        meta: { cancelEffectiveOn: end.toISOString().slice(0, 10) },
      },
      tx,
    );
  });
  const lastDay = new Date(end.getTime() - DAY);
  await notifyTenant(tenantId, {
    type: "subscription",
    title: "Fesih talebiniz onaylandı",
    body: `Hizmetiniz ${lastDay.toLocaleDateString("tr-TR", { timeZone: "UTC" })} tarihine kadar sürer. Depodaki stoğun tahliyesini ekibimiz sizinle planlar.`,
    href: "/panel/abonelik",
    email: true,
  });
  return { ok: true, lastDay };
}

/** Fesih talebini geri al (yürürlükten önce): kapanan dilim yeniden açılır */
export async function withdrawCancellation(
  actor: Actor,
  tenantId: string,
  now = new Date(),
): Promise<R> {
  if (!can(actor.role, "subscription.manage") || !canAccessTenant(actor, tenantId))
    return { ok: false, error: "Yetki yok" };
  const t = await db().tenant.findUniqueOrThrow({ where: { id: tenantId } });
  if (!t.cancelRequestedAt) return { ok: false, error: "Fesih talebi yok" };
  if (t.cancelEffectiveOn && t.cancelEffectiveOn.getTime() <= today(now).getTime())
    return { ok: false, error: "Fesih yürürlüğe girdi; yeni paket atayın" };
  await db().$transaction(async (tx) => {
    if (t.cancelEffectiveOn)
      await tx.subscriptionPeriod.updateMany({
        where: { tenantId, endsOn: t.cancelEffectiveOn },
        data: { endsOn: null },
      });
    await tx.tenant.update({
      where: { id: tenantId },
      data: { cancelRequestedAt: null, cancelEffectiveOn: null },
    });
    await audit(
      {
        actorUserId: actor.userId,
        tenantId,
        action: "subscription.changed",
        entity: "Tenant",
        entityId: tenantId,
        meta: { cancelWithdrawn: true },
      },
      tx,
    );
  });
  return { ok: true };
}

/** Günlük: ileri tarihli değişiklik ve fesihler yürürlüğe girer (Tenant.packageCode eşitlenir) */
export async function syncSubscriptions(now = new Date()) {
  const tenants = await db().tenant.findMany({
    where: { vendorId: null, systemRole: null },
    select: { id: true, packageCode: true, subscriptions: true },
  });
  let changed = 0;
  for (const t of tenants) {
    if (!t.subscriptions.length) continue;
    const code = currentCode(t.subscriptions, now);
    if (code !== t.packageCode) {
      await db().tenant.update({ where: { id: t.id }, data: { packageCode: code } });
      changed++;
    }
  }
  return { tenants: tenants.length, changed };
}

/* ───────────── Tahsilat ───────────── */

/**
 * Günlük hatırlatma: vadesi geçen kesilmiş faturalarda kademe yükselince e-posta (olay) gider;
 * son kademede finansa "bekletme düşünün" bildirimi. Bekletmeyi finans elle açar.
 */
export async function runDunning(now = new Date()) {
  const open = await db().invoice.findMany({
    where: { kind: "INVOICE", status: "ISSUED", dueAt: { lt: now } },
    include: { tenant: { select: { name: true, billingHold: true } } },
  });
  const sent: { number: string; level: ReminderLevel }[] = [];
  for (const inv of open) {
    const level = dueReminderLevel(inv.dueAt, now);
    if (level <= inv.reminderLevel) continue;
    const gross = invoiceAmounts(inv).grossCents;
    await db().$transaction(async (tx) => {
      await tx.invoice.update({
        where: { id: inv.id },
        data: { reminderLevel: level, lastReminderAt: now },
      });
      await emit(
        tx,
        "invoice.reminder.v1",
        {
          invoiceId: inv.id,
          number: inv.number!,
          grossCents: gross,
          level,
          daysOverdue: daysOverdue(inv.dueAt, now),
        },
        { tenantId: inv.tenantId },
      );
      await audit(
        {
          actorUserId: null,
          tenantId: inv.tenantId,
          action: "invoice.generated",
          entity: "Invoice",
          entityId: inv.id,
          meta: { reminder: level, label: REMINDER_LABEL[level] },
        },
        tx,
      );
    });
    if (level === 3 && !inv.tenant.billingHold)
      await notifyStaff("invoice.write", {
        type: "subscription",
        tenantId: inv.tenantId,
        title: `${inv.tenant.name}: ${inv.number} için son ihtar gönderildi; sevkiyat bekletmesini değerlendirin`,
        href: "/admin/abonelikler",
      });
    sent.push({ number: inv.number!, level });
  }
  return { checked: open.length, sent };
}

/** Finans: ödeme gecikmesinde yeni sevkiyat bildirimini bekletir / açar */
export async function setBillingHold(
  actor: Actor,
  tenantId: string,
  on: boolean,
  reason: string,
): Promise<R> {
  if (!can(actor.role, "invoice.write") || !canAccessTenant(actor, tenantId))
    return { ok: false, error: "Yetki yok" };
  if (on && reason.trim().length < 5) return { ok: false, error: "Nedeni yazın" };
  await db().tenant.update({
    where: { id: tenantId },
    data: { billingHold: on, billingHoldReason: on ? reason.trim().slice(0, 300) : null },
  });
  await audit({
    actorUserId: actor.userId,
    tenantId,
    action: "tenant.updated",
    entity: "Tenant",
    entityId: tenantId,
    meta: { billingHold: on, reason: reason.slice(0, 300) },
  });
  await notifyTenant(tenantId, {
    type: "subscription",
    title: on
      ? "Ödeme gecikmesi nedeniyle yeni sevkiyat kabulü durduruldu"
      : "Sevkiyat kabulü yeniden açıldı",
    body: on
      ? "Açık faturanız ödenince yeni sevkiyat bildirimi yapabilirsiniz. Depodaki siparişleriniz gönderilmeye devam eder."
      : "Yeni sevkiyat bildirimi yapabilirsiniz.",
    href: "/panel/abonelik",
    email: true,
  });
  return { ok: true };
}
