import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@avrupadasat/core/roles";
import { decryptField } from "@avrupadasat/db";
import { getCompany } from "./company";
import { db } from "./db";
import { updateRegistrationStep } from "./registration";

const run = `reg${Date.now()}`;
let T: string;
let admin: Actor, ops: Actor;

describe.skipIf(!process.env.DATABASE_URL)("kayıt adımı ↔ şirket bilgisi tek kaynak", () => {
  beforeAll(async () => {
    T = (await db().tenant.create({ data: { name: "Reg", slug: `${run}-t` } })).id;
    const a = await db().user.create({
      data: { email: `${run}-a@t.local`, name: "Admin", staffRole: "ADMIN" },
    });
    const o = await db().user.create({
      data: { email: `${run}-o@t.local`, name: "Ops", staffRole: "OPS" },
    });
    admin = { userId: a.id, role: "ADMIN", tenantId: null };
    ops = { userId: o.id, role: "OPS", tenantId: null };
    await db().registrationTask.createMany({
      data: (["UST_ID", "VERGI_NO", "TICARET_SICILI"] as const).map((step) => ({
        tenantId: T,
        step,
      })),
    });
  });
  afterAll(async () => {
    await db().outboxEvent.deleteMany({ where: { tenantId: T } });
    await db().tenant.delete({ where: { id: T } });
    await db().user.deleteMany({ where: { email: { startsWith: run } } });
  });

  it("değer girilmeden adım Tamam yapılamaz", async () => {
    const r = await updateRegistrationStep(admin, { tenantId: T, step: "UST_ID", status: "TAMAM" });
    expect(r).toMatchObject({ ok: false, fieldErrors: { vatId: expect.any(String) } });
    const bad = await updateRegistrationStep(admin, {
      tenantId: T,
      step: "UST_ID",
      status: "TAMAM",
      values: { vatId: "DE12" },
    });
    expect(bad.ok).toBe(false);
    const st = await db().registrationTask.findUnique({
      where: { tenantId_step: { tenantId: T, step: "UST_ID" } },
    });
    expect(st?.status).toBe("BEKLIYOR");
  });

  it("Tamam + değer: adım ve şirket kaydı aynı işlemde güncellenir", async () => {
    expect(
      await updateRegistrationStep(admin, {
        tenantId: T,
        step: "UST_ID",
        status: "TAMAM",
        values: { vatId: "de 123456789" },
      }),
    ).toEqual({ ok: true });
    expect(
      await updateRegistrationStep(admin, {
        tenantId: T,
        step: "TICARET_SICILI",
        status: "TAMAM",
        values: {
          registerNumber: "HRB 42",
          registerCourt: "Amtsgericht Köln",
          registeredAt: "2026-10-01",
        },
      }),
    ).toEqual({ ok: true });
    expect(
      await updateRegistrationStep(admin, {
        tenantId: T,
        step: "VERGI_NO",
        status: "TAMAM",
        values: { taxNumber: "12/345/67890" },
      }),
    ).toEqual({ ok: true });
    const c = await getCompany(T, { revealTax: true });
    expect(c).toMatchObject({
      vatId: "DE123456789",
      registerNumber: "HRB 42",
      registerCourt: "Amtsgericht Köln",
      taxNumber: "12/345/67890",
    });
    const t = await db().tenant.findUniqueOrThrow({ where: { id: T } });
    expect(t.taxNumberEnc).not.toContain("67890");
    expect(decryptField(t.taxNumberEnc!)).toBe("12/345/67890");
  });

  it("kayıtlı değer varken yeniden girmek gerekmez; yetkisiz rol güncelleyemez", async () => {
    expect(
      await updateRegistrationStep(admin, { tenantId: T, step: "VERGI_NO", status: "TAMAM" }),
    ).toEqual({ ok: true });
    expect(
      await updateRegistrationStep(ops, { tenantId: T, step: "UST_ID", status: "SORUN" }),
    ).toMatchObject({ ok: false, error: "Yetki yok" });
  });
});
