import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@avrupadasat/core/roles";
import { activityFeed } from "./dashboard";
import { db } from "./db";
import { syncSystemTasks, systemTaskKey } from "./system-tasks";
import { customerMarkDone, listCustomerTasks, updateTask } from "./tasks";

const run = `sys${Date.now()}`;
let T: string;
let owner: Actor, admin: Actor;

describe.skipIf(!process.env.DATABASE_URL)("tek yapılacaklar modeli: sistem görevleri", () => {
  beforeAll(async () => {
    T = (await db().tenant.create({ data: { name: "Sys", slug: `${run}-t` } })).id;
    const c = await db().user.create({ data: { email: `${run}-c@t.local`, name: "Sahip" } });
    const a = await db().user.create({
      data: { email: `${run}-a@t.local`, name: "Admin", staffRole: "ADMIN" },
    });
    await db().membership.create({ data: { tenantId: T, userId: c.id, role: "CLIENT_OWNER" } });
    owner = { userId: c.id, role: "CLIENT_OWNER", tenantId: T };
    admin = { userId: a.id, role: "ADMIN", tenantId: null };
  });
  afterAll(async () => {
    await db().tenant.delete({ where: { id: T } });
    await db().user.deleteMany({ where: { email: { startsWith: run } } });
  });

  it("hazırlık adımları görev olarak oluşur; tekrar çalışması kopya üretmez", async () => {
    const a = await syncSystemTasks(T);
    await syncSystemTasks(T);
    expect(a.map((x) => x.id)).toContain("catalog");
    const n = await db().task.count({ where: { tenantId: T, systemKey: { not: null } } });
    expect(n).toBe(a.length);
    const open = await listCustomerTasks(T, { status: "OPEN" });
    expect(open.some((t) => t.systemKey === systemTaskKey("catalog"))).toBe(true);
  });

  it("veri değişince görev kapanır ve yeniden açılır; Görevlerim ve akış aynı kaydı görür", async () => {
    await db().stockItem.create({ data: { tenantId: T, sku: "S1", name: "Ürün", quantity: 1 } });
    const s = await syncSystemTasks(T);
    expect(s.find((x) => x.id === "catalog")?.done).toBe(true);
    const cat = await db().task.findUniqueOrThrow({
      where: { tenantId_systemKey: { tenantId: T, systemKey: systemTaskKey("catalog") } },
    });
    expect(cat.status).toBe("COMPLETED");
    const feed = await activityFeed(T, owner.userId);
    expect(feed.todo.some((x) => x.title === cat.title)).toBe(false);
    expect(feed.todo.some((x) => x.href === "/panel/sevkiyatlar")).toBe(true);
    await db().stockItem.deleteMany({ where: { tenantId: T } });
    await syncSystemTasks(T);
    expect((await db().task.findUniqueOrThrow({ where: { id: cat.id } })).status).toBe("PENDING");
  });

  it("sistem görevi elle kapatılamaz: müşteri 'yaptım' diyemez, ekip durumu değiştiremez", async () => {
    const cat = await db().task.findUniqueOrThrow({
      where: { tenantId_systemKey: { tenantId: T, systemKey: systemTaskKey("catalog") } },
    });
    expect(await customerMarkDone(owner, cat.id, undefined)).toMatchObject({ ok: false });
    expect(await updateTask(admin, cat.id, { status: "COMPLETED" })).toMatchObject({ ok: true });
    expect((await db().task.findUniqueOrThrow({ where: { id: cat.id } })).status).toBe("PENDING");
  });
});
