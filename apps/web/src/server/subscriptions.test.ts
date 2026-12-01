import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@avrupadasat/core/roles";
import { db } from "./db";
import { draftInvoice, issueInvoice } from "./billing";
import { createAsn } from "./shipments";
import {
  changePackage,
  confirmCancellation,
  requestCancellation,
  runDunning,
  setBillingHold,
  setPackageFrom,
  syncSubscriptions,
  withdrawCancellation,
} from "./subscriptions";

const run = `sub${Date.now()}`;
let T: string, O: string, owner: Actor, finance: Actor, ops: Actor, partner: Actor;
const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe.skipIf(!process.env.DATABASE_URL)(
  "abonelik geçmişi, kıst, fesih, hatırlatma, bekletme",
  () => {
    beforeAll(async () => {
      T = (
        await db().tenant.create({
          data: {
            name: "Abone",
            slug: `${run}-t`,
            status: "ACTIVE",
            businessAddress: "Cad. 1, 34000 İstanbul, Türkiye",
            vatMode: "NON_EU_NOT_TAXABLE",
            vatRatePct: 0,
          },
        })
      ).id;
      O = (await db().tenant.create({ data: { name: "Öteki", slug: `${run}-o` } })).id;
      const u = await db().user.create({ data: { email: `${run}-o@t.local`, name: "Sahip" } });
      const f = await db().user.create({
        data: { email: `${run}-f@t.local`, name: "Fin", staffRole: "FINANCE" },
      });
      const o = await db().user.create({
        data: { email: `${run}-x@t.local`, name: "Ops", staffRole: "OPS" },
      });
      owner = { userId: u.id, role: "CLIENT_OWNER", tenantId: T };
      finance = { userId: f.id, role: "FINANCE", tenantId: null };
      ops = { userId: o.id, role: "OPS", tenantId: null };
      partner = { userId: o.id, role: "PARTNER", tenantId: null, partnerTenantIds: [O] };
    });
    afterAll(async () => {
      const ids = { in: [T, O] };
      await db().auditLog.deleteMany({ where: { tenantId: ids } });
      await db().outboxEvent.deleteMany({ where: { tenantId: ids } });
      await db()
        .notification.deleteMany({ where: { tenantId: ids } })
        .catch(() => undefined);
      await db().invoice.updateMany({ where: { tenantId: ids }, data: { correctsId: null } });
      await db().tenant.deleteMany({ where: { id: ids } });
      await db().user.deleteMany({ where: { email: { startsWith: run } } });
    });

    it("paket geçmişi ay içinde değişince fatura gün bazlı iki kalem çıkarır", async () => {
      await db().$transaction(async (tx) => {
        await setPackageFrom(tx, T, "OPERASYON", d("2031-01-01"), null);
        await setPackageFrom(tx, T, "PAZARA_GIRIS", d("2031-03-11"), null);
      });
      const inv = await draftInvoice(T, "2031-03", "u");
      const subs = inv.lines.filter((l) => l.code === "SUB");
      expect(subs.map((l) => l.description)).toEqual([
        "Operasyon paketi (aylık, 10/31 gün)",
        "Pazara Giriş paketi (aylık, 21/31 gün)",
      ]);
      const spans = await db().subscriptionPeriod.findMany({
        where: { tenantId: T },
        orderBy: { startsOn: "asc" },
      });
      expect(
        spans.map((s) => [s.packageCode, s.endsOn?.toISOString().slice(0, 10) ?? null]),
      ).toEqual([
        ["OPERASYON", "2031-03-11"],
        ["PAZARA_GIRIS", null],
      ]);
    });

    it("ekip değişikliği: yetki ve firma erişimi; düşürme ay başında, sync yürürlüğe sokar", async () => {
      expect(await changePackage(ops, T, "OPERASYON", "")).toMatchObject({ ok: false });
      expect(await changePackage(partner, T, "OPERASYON", "")).toMatchObject({ ok: false });
      const now = new Date("2031-04-10T10:00:00Z");
      await db().tenant.update({ where: { id: T }, data: { packageCode: "PAZARA_GIRIS" } });
      const r = await changePackage(finance, T, "OPERASYON", "talep", { now });
      expect(r).toMatchObject({ ok: true });
      expect((r as { effectiveOn: Date }).effectiveOn.toISOString().slice(0, 10)).toBe(
        "2031-05-01",
      );
      await syncSubscriptions(new Date("2031-04-20T00:00:00Z"));
      expect((await db().tenant.findUniqueOrThrow({ where: { id: T } })).packageCode).toBe(
        "PAZARA_GIRIS",
      );
      await syncSubscriptions(new Date("2031-05-02T00:00:00Z"));
      expect((await db().tenant.findUniqueOrThrow({ where: { id: T } })).packageCode).toBe(
        "OPERASYON",
      );
    });

    it("fesih: yalnız sahip talep eder, ekip onaylar; geri alınabilir", async () => {
      // Gerçek tarihle çalışan akış: geçmişten başlayan açık dilim
      await db().subscriptionPeriod.deleteMany({ where: { tenantId: T } });
      await db().$transaction((tx) => setPackageFrom(tx, T, "OPERASYON", d("2026-01-01"), null));
      expect(await requestCancellation({ ...owner, role: "CLIENT_USER" }, "")).toMatchObject({
        ok: false,
      });
      const r = await requestCancellation(owner, "Pazarı bırakıyoruz");
      expect(r).toMatchObject({ ok: true });
      expect(await requestCancellation(owner, "")).toMatchObject({ ok: false });
      expect(await confirmCancellation(partner, T)).toMatchObject({ ok: false });
      const c = await confirmCancellation(finance, T);
      expect(c).toMatchObject({ ok: true });
      const t = await db().tenant.findUniqueOrThrow({ where: { id: T } });
      expect(t.cancelEffectiveOn).toBeTruthy();
      const open = await db().subscriptionPeriod.findMany({ where: { tenantId: T, endsOn: null } });
      expect(open).toHaveLength(0);
      expect(await withdrawCancellation(finance, T)).toMatchObject({ ok: true });
      expect(await db().subscriptionPeriod.count({ where: { tenantId: T, endsOn: null } })).toBe(1);
      expect(
        (await db().tenant.findUniqueOrThrow({ where: { id: T } })).cancelRequestedAt,
      ).toBeNull();
    });

    it("hatırlatma kademesi bir kez gönderilir; son ihtarda finansa bildirim; bekletme ASN'yi durdurur", async () => {
      const inv = await issueInvoice((await draftInvoice(T, "2026-06", "u")).id, "u");
      await db().invoice.update({ where: { id: inv.id }, data: { dueAt: d("2031-06-01") } });
      const a = await runDunning(d("2031-06-05"));
      expect(a.sent.find((x) => x.number === inv.number)).toMatchObject({ level: 1 });
      expect(
        (await runDunning(d("2031-06-06"))).sent.find((x) => x.number === inv.number),
      ).toBeUndefined();
      expect(
        (await runDunning(d("2031-06-30"))).sent.find((x) => x.number === inv.number),
      ).toMatchObject({
        level: 3,
      });
      const events = await db().outboxEvent.findMany({
        where: { tenantId: T, type: "invoice.reminder.v1" },
      });
      expect(events.map((e) => (e.payload as { level: number }).level).sort()).toEqual([1, 3]);
      expect(await setBillingHold(ops, T, true, "ödenmedi")).toMatchObject({ ok: false });
      expect(await setBillingHold(finance, T, true, "x")).toMatchObject({ ok: false });
      expect(await setBillingHold(finance, T, true, `${inv.number} ödenmedi`)).toMatchObject({
        ok: true,
      });
      await expect(
        createAsn(
          T,
          {
            reference: `${run}-asn`,
            pallets: 1,
            cartons: 2,
            lines: [{ sku: "X", quantity: 1 }],
          } as never,
          "u",
        ),
      ).rejects.toThrow(/durduruldu/);
      expect(await setBillingHold(finance, T, false, "")).toMatchObject({ ok: true });
    });
  },
);
