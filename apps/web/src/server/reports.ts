/**
 * Raporlar: servis düzeyi (ekip ve müşteri), finans özeti (ekip) ve aylık maliyet dökümü (müşteri).
 * Yalnız kayıtlardan hesaplanır; tahmin yok. Tutarlar şifreli faturalardan çözülerek toplanır.
 */
import {
  AGING_BUCKETS,
  agingBucket,
  COST_GROUP,
  mrr,
  slaMetrics,
  type AgingBucket,
  type SlaResult,
} from "@avrupadasat/core/reports";
import { isExternal, type Actor } from "@avrupadasat/core/roles";
import { invoiceAmounts } from "./billing";
import { db } from "./db";

const DAY = 86_400_000;

/** Ekip için kapsam: dış roller yalnız atandığı firmalar */
function scopeIds(actor: Actor): string[] | null {
  return isExternal(actor.role) ? [...(actor.partnerTenantIds ?? [])] : null;
}

/** Servis düzeyi; tenantIds null ise tüm firmalar */
export async function slaReport(
  tenantIds: string[] | null,
  days = 90,
  now = new Date(),
): Promise<SlaResult & { days: number }> {
  const from = new Date(now.getTime() - days * DAY);
  const t = tenantIds ? { tenantId: { in: tenantIds } } : {};
  const [shipments, orders, returns] = await Promise.all([
    db().shipment.findMany({
      where: { ...t, receivedAt: { gte: from }, arrivedAt: { not: null } },
      select: { arrivedAt: true, receivedAt: true },
    }),
    db().order.findMany({
      where: { ...t, shippedAt: { gte: from } },
      select: { orderedAt: true, shippedAt: true },
    }),
    db().returnItem.findMany({
      where: { ...t, processedAt: { gte: from } },
      select: { createdAt: true, processedAt: true, request: { select: { receivedAt: true } } },
    }),
  ]);
  return {
    days,
    ...slaMetrics({
      receipts: shipments.map((s) => ({ arrivedAt: s.arrivedAt!, receivedAt: s.receivedAt! })),
      orders: orders.map((o) => ({ orderedAt: o.orderedAt, shippedAt: o.shippedAt! })),
      // Alıcı talebiyle gelen iadede varış = "Teslim alındı"; ekip kaydında kayıt anı
      returns: returns.map((r) => ({
        arrivedAt: r.request?.receivedAt ?? r.createdAt,
        processedAt: r.processedAt!,
      })),
    }),
  };
}

export async function staffSla(actor: Actor, days = 90) {
  return slaReport(scopeIds(actor), days);
}

/* ───────────── Finans (ekip) ───────────── */

export type FinanceReport = {
  mrrCents: number;
  packages: Record<string, number>;
  months: {
    period: string;
    netCents: number;
    grossCents: number;
    paidCents: number;
    count: number;
  }[];
  aging: Record<AgingBucket, { count: number; grossCents: number }>;
  openCents: number;
  tenants: { tenantId: string; name: string; netCents: number; disbCents: number }[];
};

/** Son 12 ayın faturalanan/tahsil edilen tutarları, açık alacak yaşlandırma, MRR, firma geliri */
export async function financeReport(actor: Actor, now = new Date()): Promise<FinanceReport> {
  const ids = scopeIds(actor);
  const t = ids ? { tenantId: { in: ids } } : {};
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  const [tenants, invoices] = await Promise.all([
    db().tenant.findMany({
      where: {
        ...(ids ? { id: { in: ids } } : {}),
        status: { in: ["ACTIVE", "ONBOARDING"] },
        vendorId: null,
        systemRole: null,
      },
      select: { id: true, name: true, packageCode: true, palletsInUse: true },
    }),
    db().invoice.findMany({
      where: { ...t, status: { not: "DRAFT" }, issuedAt: { gte: from } },
      include: { tenant: { select: { name: true } } },
    }),
  ]);
  const packagesCount: Record<string, number> = {};
  for (const x of tenants) {
    const k = x.packageCode ?? "NONE";
    packagesCount[k] = (packagesCount[k] ?? 0) + 1;
  }
  const months = new Map<string, FinanceReport["months"][number]>();
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const period = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    months.set(period, { period, netCents: 0, grossCents: 0, paidCents: 0, count: 0 });
  }
  const aging = Object.fromEntries(
    AGING_BUCKETS.map((b) => [b, { count: 0, grossCents: 0 }]),
  ) as FinanceReport["aging"];
  const byTenant = new Map<string, FinanceReport["tenants"][number]>();
  for (const inv of invoices) {
    const a = invoiceAmounts(inv);
    const key = inv.issuedAt!.toISOString().slice(0, 7);
    const m = months.get(key);
    // İptal edilen fatura ve iptal faturası birbirini götürür (ikisi de sayılır)
    if (m) {
      m.netCents += a.netCents;
      m.grossCents += a.grossCents;
      if (inv.status === "PAID") m.paidCents += a.grossCents;
      if (inv.kind === "INVOICE") m.count++;
    }
    if (inv.kind === "INVOICE" && inv.status === "ISSUED") {
      const b = agingBucket(inv.dueAt, now);
      aging[b].count++;
      aging[b].grossCents += a.grossCents;
    }
    const row = byTenant.get(inv.tenantId) ?? {
      tenantId: inv.tenantId,
      name: inv.tenant.name,
      netCents: 0,
      disbCents: 0,
    };
    row.netCents += a.netCents;
    row.disbCents += a.lines.filter((l) => l.code === "DISB").reduce((s, l) => s + l.totalCents, 0);
    byTenant.set(inv.tenantId, row);
  }
  return {
    mrrCents: mrr(tenants),
    packages: packagesCount,
    months: [...months.values()],
    aging,
    openCents: AGING_BUCKETS.reduce((s, b) => s + aging[b].grossCents, 0),
    tenants: [...byTenant.values()].sort((a, b) => b.netCents - a.netCents),
  };
}

/* ───────────── Müşteri: aylık maliyet dökümü ───────────── */

export type CostMonth = { period: string; groups: Record<string, number>; netCents: number };

/**
 * Firmanın son 12 ay fatura kalemleri, grup bazında (net). Kesilmiş fatura ve iptal faturaları
 * dönemine göre toplanır; taslaklar dahil değil.
 */
export async function costBreakdown(tenantId: string, now = new Date()): Promise<CostMonth[]> {
  const months: CostMonth[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    months.push({
      period: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`,
      groups: {},
      netCents: 0,
    });
  }
  const invoices = await db().invoice.findMany({
    where: { tenantId, status: { not: "DRAFT" }, period: { in: months.map((m) => m.period) } },
  });
  for (const inv of invoices) {
    const m = months.find((x) => x.period === inv.period);
    if (!m) continue;
    for (const l of invoiceAmounts(inv).lines) {
      const g = COST_GROUP[l.code] ?? "Diğer";
      m.groups[g] = (m.groups[g] ?? 0) + l.totalCents;
      m.netCents += l.totalCents;
    }
  }
  return months;
}
