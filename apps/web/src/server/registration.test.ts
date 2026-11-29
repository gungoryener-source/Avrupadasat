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
    await db().notification.deleteMany({ where: { tenantId: T } });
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

  it("USt-IdNr. tamamlanınca beyan takvimi kendiliğinden oluşur (tekrar çalışma kopya üretmez)", async () => {
    const n = await db().taxFiling.count({ where: { tenantId: T } });
    expect(n).toBeGreaterThanOrEqual(13);
    expect(
      await updateRegistrationStep(admin, { tenantId: T, step: "UST_ID", status: "TAMAM" }),
    ).toEqual({ ok: true });
    expect(await db().taxFiling.count({ where: { tenantId: T } })).toBe(n);
  });

  it("adım ayrıntıları: hedef tarih, sorumlu, belge (başka firmanın belgesi reddedilir), gerekli değil", async () => {
    const other = await db().tenant.create({ data: { name: "X", slug: `${run}-x` } });
    const foreign = await db().document.create({
      data: {
        tenantId: other.id,
        kind: "SIRKET",
        filename: "x.pdf",
        mime: "application/pdf",
        size: 1,
        sha256: "x",
        storageKey: `${run}-x`,
        uploadedById: admin.userId,
      },
    });
    expect(
      await updateRegistrationStep(admin, {
        tenantId: T,
        step: "TICARET_SICILI",
        status: "TAMAM",
        documentId: foreign.id,
      }),
    ).toMatchObject({ ok: false, error: "Belge bu firmaya ait değil" });
    expect(
      await updateRegistrationStep(admin, {
        tenantId: T,
        step: "TICARET_SICILI",
        status: "TAMAM",
        dueAt: "2026-12-15",
        assigneeId: admin.userId,
        notRequired: true,
      }),
    ).toEqual({ ok: true });
    const r = await db().registrationTask.findUniqueOrThrow({
      where: { tenantId_step: { tenantId: T, step: "TICARET_SICILI" } },
    });
    expect(r).toMatchObject({ assigneeId: admin.userId, notRequired: true });
    expect(r.dueAt?.toISOString().slice(0, 10)).toBe("2026-12-15");
    await db().document.delete({ where: { id: foreign.id } });
    await db().tenant.delete({ where: { id: other.id } });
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
