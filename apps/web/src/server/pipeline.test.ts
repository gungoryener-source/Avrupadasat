import { afterAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { salesFunnel } from "./funnel";
import { assignLead, setLeadStatus, submitLead } from "./leads";
import { createQuote } from "./quotes";
import { runLeadReminders } from "./reminders";

const run = `pipe${Date.now()}`;
const email = `${run}@firma.com.tr`;

describe.skipIf(!process.env.DATABASE_URL)("satış hattı (CRM)", () => {
  let staffId: string;
  let otherStaffId: string;
  let clientUserId: string;

  afterAll(async () => {
    const leads = await db().lead.findMany({ where: { email } });
    await db().quote.deleteMany({ where: { leadId: { in: leads.map((l) => l.id) } } });
    await db().lead.deleteMany({ where: { email } });
    await db().notification.deleteMany({
      where: { userId: { in: [staffId, otherStaffId, clientUserId].filter(Boolean) } },
    });
    await db().user.deleteMany({ where: { email: { startsWith: run } } });
  });

  it("talep oluşunca 48 saatlik rapor hedefi ve ilk aşama kaydı yazılır", async () => {
    staffId = (
      await db().user.create({
        data: { email: `${run}-sales@ornek.de`, name: "Satış Bir", staffRole: "SALES" },
      })
    ).id;
    otherStaffId = (
      await db().user.create({
        data: { email: `${run}-ops@ornek.de`, name: "Ops", staffRole: "ADMIN" },
      })
    ).id;
    clientUserId = (
      await db().user.create({ data: { email: `${run}-client@ornek.de`, name: "M" } })
    ).id;

    const r = await submitLead(
      {
        companyName: "Anadolu Tekstil",
        email,
        phone: "+90 212 000 00 00",
        category: "tekstil",
        consentKvkk: true,
        attribution: { utmSource: "linkedin", utmCampaign: `${run}-kamp` },
      },
      `198.51.100.${Date.now() % 200}`,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const lead = await db().lead.findUniqueOrThrow({
      where: { id: r.leadId },
      include: { stageChanges: true },
    });
    expect(lead.reportDueAt!.getTime() - lead.createdAt.getTime()).toBe(48 * 3_600_000);
    expect(lead.stageChanges.map((c) => c.toStatus)).toEqual(["NEW"]);
  });

  it("sorumlu yalnız aktif ekip üyesi olabilir; atanana bildirim gider", async () => {
    const lead = await db().lead.findFirstOrThrow({ where: { email } });
    expect(await assignLead(lead.id, clientUserId, otherStaffId)).toEqual({
      ok: false,
      error: "Sorumlu aktif bir ekip üyesi olmalı",
    });
    expect(await assignLead(lead.id, staffId, otherStaffId)).toEqual({ ok: true });
    expect((await db().lead.findUniqueOrThrow({ where: { id: lead.id } })).assigneeId).toBe(
      staffId,
    );
    const n = await db().notification.findFirst({ where: { userId: staffId, type: "lead" } });
    expect(n?.href).toBe(`/admin/talepler/${lead.id}`);
  });

  it("geciken rapor sorumluya bir kez hatırlatılır", async () => {
    const lead = await db().lead.findFirstOrThrow({ where: { email } });
    await db().lead.update({
      where: { id: lead.id },
      data: { reportDueAt: new Date(Date.now() - 3_600_000) },
    });
    await runLeadReminders();
    await runLeadReminders();
    const n = await db().notification.findMany({
      where: { userId: staffId, title: { startsWith: "Uygunluk raporu gecikti" } },
    });
    expect(n).toHaveLength(1);
  });

  it("aşama geçişleri geçmişe yazılır; kaybedildi nedensiz reddedilir", async () => {
    const lead = await db().lead.findFirstOrThrow({ where: { email } });
    await setLeadStatus(lead.id, { status: "CONTACTED" }, staffId);
    await setLeadStatus(lead.id, { status: "REPORT_SENT" }, staffId);
    // Aynı aşama tekrar seçilirse kayıt üretmez
    await setLeadStatus(lead.id, { status: "REPORT_SENT", notes: "not" }, staffId);
    await createQuote({
      leadId: lead.id,
      packageCode: "OPERASYON",
      companyForm: "UG",
      actorUserId: staffId,
    });
    expect(await setLeadStatus(lead.id, { status: "LOST" }, staffId)).toEqual({
      ok: false,
      error: "Kaybedilme nedeni seçin",
    });
    expect(
      await setLeadStatus(
        lead.id,
        { status: "LOST", lostReason: "COMPETITOR", lostNote: "Yerel bir firma" },
        staffId,
      ),
    ).toEqual({ ok: true });
    const after = await db().lead.findUniqueOrThrow({
      where: { id: lead.id },
      include: { stageChanges: { orderBy: { at: "asc" } } },
    });
    expect(after.stageChanges.map((c) => c.toStatus)).toEqual([
      "NEW",
      "CONTACTED",
      "REPORT_SENT",
      "QUOTED",
      "LOST",
    ]);
    expect(after.notes).toBe("not");
    expect(after).toMatchObject({ lostReason: "COMPETITOR", lostNote: "Yerel bir firma" });
    expect(after.closedAt).not.toBeNull();

    // Yeniden açılınca kapanış ve neden temizlenir
    await setLeadStatus(lead.id, { status: "QUOTED" }, staffId);
    const reopened = await db().lead.findUniqueOrThrow({ where: { id: lead.id } });
    expect(reopened).toMatchObject({ closedAt: null, lostReason: null, status: "QUOTED" });
    await setLeadStatus(lead.id, { status: "LOST", lostReason: "COMPETITOR" }, staffId);
  });

  it("huni raporu kampanya ve kayıp nedenini sayar", async () => {
    const { report } = await salesFunnel(30);
    const camp = report.byCampaign.find((r) => r.key === `${run}-kamp`);
    expect(camp).toMatchObject({ leads: 1, reports: 1, quotes: 1, won: 0, lost: 1 });
    expect(report.lostReasons.find((r) => r.code === "COMPETITOR")?.count).toBeGreaterThan(0);
  });
});
