import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@avrupadasat/core/roles";
import { creditInvoice, draftInvoice, issueInvoice, markPaid } from "./billing";
import { db } from "./db";
import { markArrived } from "./receiving";
import { costBreakdown, financeReport, slaReport } from "./reports";

const run = `rep${Date.now()}`;
let A: string, B: string, finance: Actor, partner: Actor;
const now = new Date();
const period = (() => {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
})();

describe.skipIf(!process.env.DATABASE_URL)(
  "raporlar: servis düzeyi, finans, maliyet dökümü",
  () => {
    beforeAll(async () => {
      const mk = (n: string) =>
        db().tenant.create({
          data: {
            name: n,
            slug: `${run}-${n}`,
            status: "ACTIVE",
            packageCode: "OPERASYON",
            businessAddress: "Cad. 1, 34000 İstanbul, Türkiye",
            vatMode: "NON_EU_NOT_TAXABLE",
            vatRatePct: 0,
          },
        });
      A = (await mk("A")).id;
      B = (await mk("B")).id;
      finance = { userId: "u", role: "FINANCE", tenantId: null };
      partner = { userId: "u", role: "PARTNER", tenantId: null, partnerTenantIds: [B] };
      const day = 86_400_000;
      const s = await db().shipment.create({
        data: { tenantId: A, reference: `${run}-s`, receivedAt: new Date(now.getTime() - day) },
      });
      await markArrived(s.id, A, new Date(now.getTime() - 3 * day));
      await markArrived(s.id, A, new Date()); // ikinci çağrı değiştirmez
      await db().order.create({
        data: {
          tenantId: A,
          channel: "MANUAL",
          externalId: `${run}-o`,
          status: "SHIPPED",
          shipToEnc: "x",
          orderedAt: new Date(now.getTime() - 2 * day),
          shippedAt: new Date(now.getTime() - 2 * day + 3600_000),
        },
      });
      // A: kesilip ödenen fatura; B: kesilip iptal edilen fatura
      const ia = await issueInvoice((await draftInvoice(A, period, "u")).id, "u");
      await markPaid(ia.id, "u");
      const ib = await issueInvoice((await draftInvoice(B, period, "u")).id, "u");
      await creditInvoice(ib.id, "Test iptali", "u");
    });
    afterAll(async () => {
      const ids = { in: [A, B] };
      await db().auditLog.deleteMany({ where: { tenantId: ids } });
      await db().outboxEvent.deleteMany({ where: { tenantId: ids } });
      await db().invoice.updateMany({ where: { tenantId: ids }, data: { correctsId: null } });
      await db().tenant.deleteMany({ where: { id: ids } });
    });

    it("servis düzeyi firma bazında; varış ilk kayıttan", async () => {
      const a = await slaReport([A], 90);
      expect(a.receiving.count).toBe(1);
      expect(a.receiving.avgDays).toBeGreaterThan(0);
      expect(a.shipping).toMatchObject({ count: 1 });
      const b = await slaReport([B], 90);
      expect(b.receiving.count).toBe(0);
      expect(b.shipping.count).toBe(0);
    });

    it("finans: tahsil edilen, iptal düşülmüş toplam, firma geliri; depo ortağı yalnız kendi firmasını görür", async () => {
      const f = await financeReport(finance);
      const mine = f.tenants.filter((t) => t.tenantId === A || t.tenantId === B);
      const a = mine.find((t) => t.tenantId === A)!;
      expect(a.netCents).toBeGreaterThan(0);
      expect(mine.find((t) => t.tenantId === B)!.netCents).toBe(0);
      expect(f.mrrCents).toBeGreaterThanOrEqual(2 * 34900);
      const p = await financeReport(partner);
      expect(p.tenants.map((t) => t.tenantId)).toEqual([B]);
      expect(p.months.reduce((n, m) => n + m.paidCents, 0)).toBe(0);
    });

    it("müşteri maliyet dökümü: gruplar ve iptal sonrası sıfır", async () => {
      const a = await costBreakdown(A);
      const m = a.find((x) => x.period === period)!;
      expect(m.groups["Paket ücreti"]).toBe(34900);
      expect(m.netCents).toBeGreaterThan(0);
      const b = await costBreakdown(B);
      expect(b.find((x) => x.period === period)!.netCents).toBe(0);
    });
  },
);
