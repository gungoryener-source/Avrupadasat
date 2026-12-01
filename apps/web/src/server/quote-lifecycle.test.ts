import { afterAll, describe, expect, it } from "vitest";
import { quoteScope, revisionNumber } from "@avrupadasat/core/contract";
import { db } from "./db";
import { submitLead } from "./leads";
import {
  askQuoteQuestion,
  createQuote,
  expireQuotes,
  quoteByToken,
  rejectQuote,
  sendQuote,
} from "./quotes";

const run = `ql${Date.now()}`;
const email = `${run}@firma.com.tr`;

describe("teklif kapsamı ve numara", () => {
  it("revizyon numarası kök numaradan üretilir", () => {
    expect(revisionNumber("AS-2026-0007", 1)).toBe("AS-2026-0007");
    expect(revisionNumber("AS-2026-0007", 2)).toBe("AS-2026-0007-R2");
    expect(revisionNumber("AS-2026-0007-R2", 3)).toBe("AS-2026-0007-R3");
  });

  it("dahil/hariç ve kuruluş harç aralığı", () => {
    const ug = quoteScope("PAZARA_GIRIS", "UG");
    expect(ug.included.join(" ")).toContain("Amazon.de");
    expect(ug.excluded.join(" ")).toContain("Noter");
    expect(ug.formationFees).toMatchObject({ minCents: 45_000, maxCents: 110_000 });
    expect(quoteScope("OPERASYON", "NONE").formationFees).toBeNull();
    expect(quoteScope("BASLANGIC", "GMBH").included.join(" ")).not.toContain("Depo");
  });
});

describe.skipIf(!process.env.DATABASE_URL)("teklif yaşam döngüsü", () => {
  let staffId: string;
  let leadId: string;

  afterAll(async () => {
    await db().quote.deleteMany({ where: { leadId } });
    await db().lead.deleteMany({ where: { email } });
    await db().notification.deleteMany({ where: { userId: staffId } });
    await db().user.deleteMany({ where: { email: { startsWith: run } } });
  });

  it("revizyon eskisini geçersiz kılar; soru ve red; süre dolumu", async () => {
    staffId = (
      await db().user.create({
        data: { email: `${run}-s@ornek.de`, name: "Satış", staffRole: "SALES" },
      })
    ).id;
    const r = await submitLead(
      {
        companyName: "Konya Mobilya",
        email,
        phone: "+90 332 000 00 00",
        category: "mobilya",
        consentKvkk: true,
        attribution: { gclid: "g-123", utmCampaign: "kis" },
      },
      `192.0.2.${Date.now() % 200}`,
    );
    if (!r.ok) throw new Error("talep");
    leadId = r.leadId;
    await db().lead.update({ where: { id: leadId }, data: { assigneeId: staffId } });

    const q1 = await createQuote({
      leadId,
      packageCode: "OPERASYON",
      companyForm: "UG",
      actorUserId: staffId,
    });
    expect(q1.attribution).toMatchObject({ gclid: "g-123" });
    const t1 = await sendQuote(q1.id, staffId);

    const q2 = await createQuote({
      leadId,
      packageCode: "PAZARA_GIRIS",
      companyForm: "UG",
      actorUserId: staffId,
    });
    expect(q2).toMatchObject({
      revision: 2,
      revisionOfId: q1.id,
      number: `${q1.number}-R2`,
    });
    expect((await db().quote.findUniqueOrThrow({ where: { id: q1.id } })).status).toBe(
      "SUPERSEDED",
    );
    // Eski bağlantı artık yanıtlanamaz
    expect(await rejectQuote(t1, "PRICE", "", null)).toEqual({
      ok: false,
      reason: "Bu teklif artık yanıtlanamaz",
    });
    await expect(sendQuote(q1.id, staffId)).rejects.toThrow("revizyon");

    const t2 = await sendQuote(q2.id, staffId);
    expect(await askQuoteQuestion(t2, "kısa", null)).toMatchObject({ ok: false });
    expect(await askQuoteQuestion(t2, "Depo sigortası dahil mi?", null)).toEqual({ ok: true });
    expect(await db().quoteQuestion.count({ where: { quoteId: q2.id } })).toBe(1);
    expect(
      await db().notification.count({
        where: { userId: staffId, title: { startsWith: "Teklif sorusu" } },
      }),
    ).toBe(1);

    expect(await rejectQuote(t2, "UYDURMA", "", null)).toEqual({
      ok: false,
      reason: "Bir neden seçin",
    });
    expect(await rejectQuote(t2, "PRICE", "Bütçe 2027'de", "192.0.2.9")).toEqual({ ok: true });
    const lead = await db().lead.findUniqueOrThrow({ where: { id: leadId } });
    expect(lead).toMatchObject({ status: "LOST", lostReason: "PRICE" });
    expect(lead.lostNote).toContain("Bütçe 2027'de");
    expect((await quoteByToken(t2))?.status).toBe("REJECTED");

    // Yeni revizyon gönderilip süresi dolarsa günlük iş "Süresi doldu" yapar
    const q3 = await createQuote({
      leadId,
      packageCode: "OPERASYON",
      companyForm: "NONE",
      actorUserId: staffId,
    });
    expect(q3.revision).toBe(1); // açık teklif yoktu: yeni numara
    await sendQuote(q3.id, staffId);
    await db().quote.update({
      where: { id: q3.id },
      data: { validUntil: new Date(Date.now() - 1000) },
    });
    expect(await expireQuotes()).toBeGreaterThanOrEqual(1);
    expect((await db().quote.findUniqueOrThrow({ where: { id: q3.id } })).status).toBe("EXPIRED");
  });
});
