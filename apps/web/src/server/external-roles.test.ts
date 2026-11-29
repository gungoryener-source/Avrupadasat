import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { can, canAccessTenant, documentKindsFor, type Actor } from "@avrupadasat/core/roles";
import { db } from "./db";
import { canSeeDocument, listPendingDocuments, reviewDocument } from "./documents";
import { setPartnerAssignments } from "./staff";

const run = `ext${Date.now()}`;
let A: string, B: string;
let admin: Actor, tax: Actor, broker: Actor;
const docs: Record<string, string> = {};

describe.skipIf(!process.env.DATABASE_URL)("dış kullanıcı rolleri: kapsam ve belge türleri", () => {
  beforeAll(async () => {
    A = (await db().tenant.create({ data: { name: "A", slug: `${run}-a` } })).id;
    B = (await db().tenant.create({ data: { name: "B", slug: `${run}-b` } })).id;
    const mk = (role: "ADMIN" | "TAX_ADVISOR" | "CUSTOMS_BROKER") =>
      db().user.create({ data: { email: `${run}-${role}@t.local`, name: role, staffRole: role } });
    const [a, t, c] = await Promise.all([mk("ADMIN"), mk("TAX_ADVISOR"), mk("CUSTOMS_BROKER")]);
    admin = { userId: a.id, role: "ADMIN", tenantId: null };
    const doc = (tenantId: string, kind: "VERGI" | "CMR" | "SIRKET", internal = false) =>
      db().document.create({
        data: {
          tenantId,
          kind,
          internal,
          filename: `${kind}.pdf`,
          mime: "application/pdf",
          size: 1,
          sha256: "x",
          storageKey: `${run}-${tenantId}-${kind}-${internal}`,
        },
      });
    docs.aVergi = (await doc(A, "VERGI")).id;
    docs.aCmr = (await doc(A, "CMR")).id;
    docs.aInternal = (await doc(A, "VERGI", true)).id;
    docs.bVergi = (await doc(B, "VERGI")).id;
    expect(await setPartnerAssignments(admin, t.id, [A])).toEqual({ ok: true });
    expect(await setPartnerAssignments(admin, c.id, [A])).toEqual({ ok: true });
    tax = { userId: t.id, role: "TAX_ADVISOR", tenantId: null, partnerTenantIds: [A] };
    broker = { userId: c.id, role: "CUSTOMS_BROKER", tenantId: null, partnerTenantIds: [A] };
  });
  afterAll(async () => {
    await db().auditLog.deleteMany({ where: { tenantId: { in: [A, B] } } });
    await db().notification.deleteMany({ where: { tenantId: { in: [A, B] } } });
    await db().tenant.deleteMany({ where: { id: { in: [A, B] } } });
    await db().user.deleteMany({ where: { email: { startsWith: run } } });
  });

  it("izinler: vergi danışmanı sipariş/fatura göremez; gümrük müşaviri vergi göremez", () => {
    expect(can("TAX_ADVISOR", "tax.write")).toBe(true);
    expect(can("TAX_ADVISOR", "order.read")).toBe(false);
    expect(can("TAX_ADVISOR", "invoice.read")).toBe(false);
    expect(can("CUSTOMS_BROKER", "shipment.write")).toBe(true);
    expect(can("CUSTOMS_BROKER", "tax.read")).toBe(false);
    expect(can("CUSTOMS_BROKER", "tenant.manage")).toBe(false);
  });

  it("yalnız atanmış firma", () => {
    expect(canAccessTenant(tax, A)).toBe(true);
    expect(canAccessTenant(tax, B)).toBe(false);
  });

  it("belge türü kuralı: danışman vergi belgesini, müşavir CMR'yi görür; iç belge ve başka firma hayır", async () => {
    const get = (id: string) => db().document.findUniqueOrThrow({ where: { id } });
    expect(canSeeDocument(tax, await get(docs.aVergi!))).toBe(true);
    expect(canSeeDocument(tax, await get(docs.aCmr!))).toBe(false);
    expect(canSeeDocument(tax, await get(docs.aInternal!))).toBe(false);
    expect(canSeeDocument(tax, await get(docs.bVergi!))).toBe(false);
    expect(canSeeDocument(broker, await get(docs.aCmr!))).toBe(true);
    expect(canSeeDocument(broker, await get(docs.aVergi!))).toBe(false);
    expect(documentKindsFor("ADMIN")).toBeNull();
  });

  it("onay kuyruğu ve onay işlemi aynı kuralla süzülür", async () => {
    const list = await listPendingDocuments({ pageSize: 100 }, tax);
    const ids = list.items.map((d) => d.id);
    expect(ids).toContain(docs.aVergi);
    expect(ids).not.toContain(docs.aCmr);
    expect(ids).not.toContain(docs.bVergi);
    expect(
      await reviewDocument({
        actorUserId: tax.userId,
        actor: tax,
        id: docs.bVergi!,
        decision: "APPROVED",
      }),
    ).toMatchObject({ ok: false });
    expect(
      await reviewDocument({
        actorUserId: tax.userId,
        actor: tax,
        id: docs.aVergi!,
        decision: "APPROVED",
      }),
    ).toMatchObject({ ok: true });
  });

  it("atama yalnız dış kullanıcıya yapılabilir", async () => {
    expect(await setPartnerAssignments(admin, admin.userId, [A])).toMatchObject({ ok: false });
  });
});
