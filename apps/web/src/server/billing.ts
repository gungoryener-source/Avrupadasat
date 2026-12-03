import { invoiceLines, periodRange, type InvoiceLine } from "@avrupadasat/core/billing";
import { periodSegments } from "@avrupadasat/core/subscription";
import {
  creditNoteAmounts,
  effectiveVatRate,
  nextNumber,
  numberPrefix,
  previousPeriod,
  totalsFor,
  vatModeProblem,
  type InvoiceAmounts,
} from "@avrupadasat/core/invoice";
import { invoiceSellerProblems } from "@avrupadasat/core/company.config";
import { isDemo } from "@avrupadasat/core/demo";
import { forTenant, Prisma } from "@avrupadasat/db";
import { decryptField, encryptField } from "@avrupadasat/db/crypto";
import { audit } from "./audit";
import { db } from "./db";
import { emit } from "./outbox";
import { SYSTEM_ACTOR } from "./system-tasks";

/* ───────────── Şifreli tutarlar ───────────── */

/**
 * Fatura tutarları ve kalemleri şifreli saklanır (CLAUDE.md § 5). Eski kayıtlar düz sütunlarda
 * olabilir; okuma ikisini de anlar, `encryptLegacyInvoices` eskileri dönüştürür.
 */
export function invoiceAmounts(inv: {
  amountsEnc: string | null;
  lines: unknown;
  netCents: number | null;
  vatCents: number | null;
  grossCents: number | null;
}): InvoiceAmounts {
  if (inv.amountsEnc) return JSON.parse(decryptField(inv.amountsEnc)) as InvoiceAmounts;
  return {
    lines: (inv.lines as InvoiceLine[] | null) ?? [],
    netCents: inv.netCents ?? 0,
    vatCents: inv.vatCents ?? 0,
    grossCents: inv.grossCents ?? 0,
  };
}

/** Faturayı tutarları çözülmüş haliyle döndürür (ekran ve PDF için) */
export function withAmounts<
  T extends {
    amountsEnc: string | null;
    lines: unknown;
    netCents: number | null;
    vatCents: number | null;
    grossCents: number | null;
  },
>(inv: T): T & InvoiceAmounts {
  return { ...inv, ...invoiceAmounts(inv) };
}

function amountsData(a: InvoiceAmounts) {
  return {
    amountsEnc: encryptField(JSON.stringify(a)),
    lines: Prisma.DbNull,
    netCents: null,
    vatCents: null,
    grossCents: null,
  };
}

export type InvoiceBuyer = {
  name: string;
  address: string;
  vatId: string | null;
};

export function invoiceBuyer(inv: { buyerEnc: string | null }): InvoiceBuyer | null {
  return inv.buyerEnc ? (JSON.parse(decryptField(inv.buyerEnc)) as InvoiceBuyer) : null;
}

/** Eski düz tutarlı faturaları şifreler (derlemede demo yükseltmesi ve seed çağırır); idempotent */
export async function encryptLegacyInvoices(limit = 500) {
  const rows = await db().invoice.findMany({
    where: { amountsEnc: null },
    take: limit,
  });
  for (const r of rows)
    await db().invoice.update({ where: { id: r.id }, data: amountsData(invoiceAmounts(r)) });
  return rows.length;
}

/* ───────────── Kullanım ───────────── */

/** Günlük depo anlık görüntüsü (worker her gün çalıştırır) — idempotent */
export async function snapshotStorage(day = new Date()) {
  const d = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()));
  const tenants = await db().tenant.findMany({
    where: { status: { in: ["ACTIVE", "ONBOARDING"] } },
    select: { id: true, palletsInUse: true },
  });
  for (const t of tenants) {
    await db().storageSnapshot.upsert({
      where: { tenantId_day: { tenantId: t.id, day: d } },
      update: { pallets: t.palletsInUse },
      create: { tenantId: t.id, day: d, pallets: t.palletsInUse },
    });
  }
  return tenants.length;
}

export async function usageFor(tenantId: string, period: string) {
  const [from, to] = periodRange(period);
  const t = forTenant(db(), tenantId);
  const tenant = await db().tenant.findUniqueOrThrow({ where: { id: tenantId } });
  const [snaps, received, shipped, prefba, returns, disb, spans] = await Promise.all([
    t.storageSnapshot.findMany({ where: { day: { gte: from, lt: to } } }),
    t.shipment.aggregate({ where: { receivedAt: { gte: from, lt: to } }, _sum: { cartons: true } }),
    t.order.count({ where: { shippedAt: { gte: from, lt: to } } }),
    t.workOrder.aggregate({
      where: { type: "PRE_FBA", completedAt: { gte: from, lt: to } },
      _sum: { cartons: true },
    }),
    t.returnItem.count({ where: { processedAt: { gte: from, lt: to } } }),
    t.disbursement.findMany({ where: { incurredAt: { gte: from, lt: to }, invoiceId: null } }),
    t.subscriptionPeriod.findMany({ orderBy: { startsOn: "asc" } }),
  ]);
  const avgPallets = snaps.length
    ? snaps.reduce((s, x) => s + x.pallets, 0) / snaps.length
    : tenant.palletsInUse;
  return {
    tenant,
    disbursementIds: disb.map((d) => d.id),
    usage: {
      packageCode: tenant.packageCode,
      avgPallets,
      inboundCartons: received._sum.cartons ?? 0,
      ordersShipped: shipped,
      preFbaCartons: prefba._sum.cartons ?? 0,
      returnsProcessed: returns,
      disbursements: disb.map((d) => ({ description: d.description, amountCents: d.amountCents })),
      // Abonelik geçmişi varsa aylık ücret dilimlere göre gün bazlı; yoksa tüm dönem mevcut paket
      segments: spans.length ? periodSegments(spans, from, to) : undefined,
    },
  };
}

/** Dönemin geçerli (iptal edilmemiş) faturası veya taslağı */
async function periodInvoice(tenantId: string, period: string) {
  return db().invoice.findFirst({
    where: { tenantId, period, kind: "INVOICE", status: { not: "VOID" } },
    orderBy: { createdAt: "desc" },
  });
}

/** Taslak fatura üretir/yeniler (kesilmiş fatura değiştirilmez) */
export async function draftInvoice(tenantId: string, period: string, actorUserId: string) {
  const { tenant, usage } = await usageFor(tenantId, period);
  const rate = effectiveVatRate(tenant.vatMode, tenant.vatRatePct);
  const amounts = totalsFor(invoiceLines(usage), rate);
  const existing = await periodInvoice(tenantId, period);
  if (existing && existing.status !== "DRAFT") return withAmounts(existing);
  const data = { ...amountsData(amounts), vatRatePct: rate, vatMode: tenant.vatMode };
  const inv = existing
    ? await db().invoice.update({ where: { id: existing.id }, data })
    : await db().invoice.create({ data: { tenantId, period, ...data } });
  await audit({
    actorUserId,
    tenantId,
    action: "invoice.generated",
    entity: "Invoice",
    entityId: inv.id,
    meta: { period, draft: true },
  });
  return withAmounts(inv);
}

async function nextInvoiceNumber(tx: Prisma.TransactionClient, kind: "INVOICE" | "CREDIT_NOTE") {
  const prefix = numberPrefix(kind, new Date().getFullYear());
  // Kesintisiz numara: aynı anda iki kesim çakışmasın diye seriye kilit
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${prefix}))`;
  const last = await tx.invoice.findFirst({
    where: { number: { startsWith: prefix } },
    orderBy: { number: "desc" },
    select: { number: true },
  });
  return nextNumber(prefix, last?.number ?? null);
}

function buyerOf(t: {
  name: string;
  legalName: string | null;
  businessAddress: string | null;
  vatId: string | null;
}): InvoiceBuyer {
  return {
    name: t.legalName ?? t.name,
    address: t.businessAddress ?? "",
    vatId: t.vatId?.trim() || null,
  };
}

/** Faturayı keser: numara, vade, alıcı bilgisi; masrafları faturaya bağlar. Sonrası değişmez. */
export async function issueInvoice(invoiceId: string, actorUserId: string) {
  return db().$transaction(async (tx) => {
    const inv = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    if (inv.status !== "DRAFT") throw new Error("Yalnız taslak fatura kesilebilir");
    const seller = invoiceSellerProblems();
    if (seller.length && !isDemo())
      throw new Error(`Şirket bilgisi eksik, fatura kesilemez: ${seller.join(", ")}`);
    // Son durum: taslaktan bu yana yeni kullanım eklendiyse yeniden hesapla
    const { usage, disbursementIds, tenant } = await usageFor(inv.tenantId, inv.period);
    const problem = vatModeProblem(tenant.vatMode, tenant.vatId);
    if (problem) throw new Error(problem);
    if (!tenant.businessAddress?.trim())
      throw new Error("Faturada alıcı adresi zorunlu; firma kartına işletme adresini girin.");
    const rate = effectiveVatRate(tenant.vatMode, tenant.vatRatePct);
    const amounts = totalsFor(invoiceLines(usage), rate);
    if (amounts.netCents <= 0) throw new Error("Tutarı sıfır olan fatura kesilmez");
    const issued = await tx.invoice.update({
      where: { id: inv.id },
      data: {
        number: await nextInvoiceNumber(tx, "INVOICE"),
        status: "ISSUED",
        issuedAt: new Date(),
        dueAt: new Date(Date.now() + 14 * 86_400_000),
        ...amountsData(amounts),
        vatRatePct: rate,
        vatMode: tenant.vatMode,
        buyerEnc: encryptField(JSON.stringify(buyerOf(tenant))),
      },
    });
    await tx.disbursement.updateMany({
      where: { id: { in: disbursementIds } },
      data: { invoiceId: inv.id },
    });
    await emit(
      tx,
      "invoice.issued.v1",
      { invoiceId: inv.id, number: issued.number!, grossCents: amounts.grossCents },
      { tenantId: inv.tenantId },
    );
    await audit(
      {
        actorUserId,
        tenantId: inv.tenantId,
        action: "invoice.generated",
        entity: "Invoice",
        entityId: inv.id,
        meta: { number: issued.number },
      },
      tx,
    );
    return withAmounts(issued);
  });
}

/**
 * İptal (Storno) faturası: kesilmiş fatura silinmez; aynı kalemler eksi tutarla yeni numarayla
 * (G serisi) kesilir, asıl fatura VOID olur. Faturaya bağlı masraflar serbest kalır; dönem için
 * yeni taslak oluşturulup düzeltilmiş fatura kesilebilir.
 */
export async function creditInvoice(invoiceId: string, reason: string, actorUserId: string) {
  const why = reason.trim();
  if (why.length < 5) throw new Error("İptal nedenini yazın (en az 5 karakter)");
  return db().$transaction(async (tx) => {
    const inv = await tx.invoice.findUniqueOrThrow({
      where: { id: invoiceId },
      include: { creditBy: true },
    });
    if (inv.kind !== "INVOICE" || (inv.status !== "ISSUED" && inv.status !== "PAID"))
      throw new Error("Yalnız kesilmiş fatura iptal edilebilir");
    if (inv.creditBy) throw new Error("Bu fatura zaten iptal edildi");
    const credit = await tx.invoice.create({
      data: {
        tenantId: inv.tenantId,
        kind: "CREDIT_NOTE",
        period: inv.period,
        status: "ISSUED",
        number: await nextInvoiceNumber(tx, "CREDIT_NOTE"),
        issuedAt: new Date(),
        vatRatePct: inv.vatRatePct,
        vatMode: inv.vatMode,
        buyerEnc: inv.buyerEnc,
        correctsId: inv.id,
        ...amountsData(creditNoteAmounts(invoiceAmounts(inv))),
      },
    });
    await tx.invoice.update({ where: { id: inv.id }, data: { status: "VOID" } });
    await tx.disbursement.updateMany({ where: { invoiceId: inv.id }, data: { invoiceId: null } });
    await audit(
      {
        actorUserId,
        tenantId: inv.tenantId,
        action: "invoice.generated",
        entity: "Invoice",
        entityId: credit.id,
        meta: { creditNote: credit.number, corrects: inv.number, reason: why.slice(0, 200) },
      },
      tx,
    );
    return withAmounts(credit);
  });
}

export async function markPaid(invoiceId: string, actorUserId: string) {
  const inv = await db().invoice.update({
    where: { id: invoiceId, status: "ISSUED", kind: "INVOICE" },
    data: { status: "PAID", paidAt: new Date() },
  });
  await audit({
    actorUserId,
    tenantId: inv.tenantId,
    action: "invoice.generated",
    entity: "Invoice",
    entityId: inv.id,
    meta: { paid: true },
  });
  return inv;
}

/**
 * Aylık çalışma (her ayın 1'i, cron "fatura"): önceki ayın taslakları hazırlanır ve finans için
 * firma başına görev açılır. Kesim ekipte kalır (otomatik kesim yok).
 */
export async function monthlyDraftRun(now = new Date()) {
  const period = previousPeriod(now);
  const tenants = await db().tenant.findMany({
    // Tedarikçi depo hesapları müşteri değildir. TODO(verify): tedarikçi depo ücretlendirmesi belirlenecek
    where: { status: { in: ["ACTIVE", "ONBOARDING"] }, vendorId: null, systemRole: null },
    select: { id: true, name: true },
  });
  let drafted = 0;
  for (const t of tenants) {
    const inv = await draftInvoice(t.id, period, SYSTEM_ACTOR);
    if (inv.status !== "DRAFT" || inv.netCents <= 0) continue;
    drafted++;
    const systemKey = `invoice:${period}`;
    await db().task.upsert({
      where: { tenantId_systemKey: { tenantId: t.id, systemKey } },
      update: {},
      create: {
        tenantId: t.id,
        systemKey,
        title: `Fatura taslağı hazır: ${period}`,
        description: "Taslağı kontrol edip kesin (Faturalar sayfası).",
        category: "FATURA",
        customerVisible: false,
        createdById: SYSTEM_ACTOR,
        dueAt: new Date(now.getTime() + 5 * 86_400_000),
      },
    });
  }
  return { period, tenants: tenants.length, drafted };
}

export function linesOfInvoice(inv: Parameters<typeof invoiceAmounts>[0]): InvoiceLine[] {
  return invoiceAmounts(inv).lines;
}
