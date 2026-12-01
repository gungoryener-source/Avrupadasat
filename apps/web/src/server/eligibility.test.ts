import { afterAll, describe, expect, it } from "vitest";
import { viewReport } from "@avrupadasat/core/eligibility";
import { db } from "./db";
import {
  contentOf,
  ensureDraft,
  initialAnswers,
  reportByToken,
  saveReport,
  sendReport,
} from "./eligibility";
import { submitLead } from "./leads";
import { reportPdf } from "./report-pdf";

const run = `rep${Date.now()}`;
const email = `${run}@firma.com.tr`;

describe.skipIf(!process.env.DATABASE_URL)("uygunluk raporu", () => {
  let staffId: string;
  let leadId: string;

  afterAll(async () => {
    await db().lead.deleteMany({ where: { email } });
    await db().user.deleteMany({ where: { email: { startsWith: run } } });
  });

  it("talep yanıtlarından başlangıç girdileri", () => {
    expect(
      initialAnswers({ category: "elektronik", profile: { channels: ["amazon", "b2b"] } }),
    ).toMatchObject({ category: "elektronik", electric: true, buyers: "both" });
    expect(initialAnswers({ category: "?", profile: { channels: ["b2b"] } })).toMatchObject({
      category: "diger",
      buyers: "B2B",
    });
  });

  it("taslak → düzenle → gönder → bağlantı; sürüm kilitlenir", async () => {
    staffId = (
      await db().user.create({
        data: { email: `${run}-s@ornek.de`, name: "Satış", staffRole: "SALES" },
      })
    ).id;
    const r = await submitLead(
      {
        companyName: "Bursa Elektrik",
        email,
        phone: "+90 224 000 00 00",
        category: "elektronik",
        consentKvkk: true,
        profile: { channels: ["amazon"] },
      },
      `203.0.113.${Date.now() % 200}`,
    );
    if (!r.ok) throw new Error("talep");
    leadId = r.leadId;

    const draft = await ensureDraft(leadId, staffId);
    expect(draft.version).toBe(1);
    expect((await ensureDraft(leadId, staffId)).id).toBe(draft.id);
    const lead = await db().lead.findUniqueOrThrow({ where: { id: leadId } });
    expect(lead.status).toBe("REPORT_IN_PROGRESS");

    const c = contentOf(draft);
    expect(c.checklist.map((i) => i.id)).toEqual(expect.arrayContaining(["ce", "weee", "lucid"]));
    expect(c.channels[0]?.code).toBe("amazon");

    // Özetsiz gönderilmez
    expect(await sendReport(draft.id, staffId)).toEqual({
      ok: false,
      error: "Göndermeden önce özet yazın",
    });
    // Geçersiz içerik reddedilir
    expect((await saveReport(draft.id, { ...c, companyModel: "AG" }, staffId)).ok).toBe(false);
    // Yanıt değişince kontrol listesi yeniden üretilir (elektrik yok → WEEE yok)
    expect(
      await saveReport(
        draft.id,
        {
          ...c,
          answers: { ...c.answers, category: "tekstil", electric: false },
          customs: {
            goodsValueCents: 500_000,
            freightCents: 20_000,
            dutyRatePct: 0,
            reducedVat: false,
          },
          summary: "Ürünleriniz uygun görünüyor.",
        },
        staffId,
      ),
    ).toEqual({ ok: true });
    const saved = contentOf(
      await db().eligibilityReport.findUniqueOrThrow({ where: { id: draft.id } }),
    );
    expect(saved.checklist.map((i) => i.id)).not.toContain("weee");
    expect(saved.checklist.map((i) => i.id)).toContain("textile");

    const sent = await sendReport(draft.id, staffId);
    expect(sent.ok).toBe(true);
    if (!sent.ok) return;
    expect(await sendReport(draft.id, staffId)).toEqual({
      ok: false,
      error: "Rapor zaten gönderildi",
    });
    expect((await saveReport(draft.id, saved, staffId)).ok).toBe(false);
    expect((await db().lead.findUniqueOrThrow({ where: { id: leadId } })).status).toBe(
      "REPORT_SENT",
    );

    // Ham token veritabanına ve olay yüküne düz yazılmaz
    const ev = await db().outboxEvent.findFirstOrThrow({
      where: { type: "report.sent.v1", payload: { path: ["reportId"], equals: draft.id } },
    });
    expect(JSON.stringify(ev.payload)).not.toContain(sent.token);
    const row = await db().eligibilityReport.findUniqueOrThrow({ where: { id: draft.id } });
    expect(row.publicTokenHash).not.toBe(sent.token);

    const pub = await reportByToken(sent.token, true);
    expect(pub?.id).toBe(draft.id);
    expect(
      (await db().eligibilityReport.findUniqueOrThrow({ where: { id: draft.id } })).viewedAt,
    ).not.toBeNull();
    expect(await reportByToken("yanlis")).toBeNull();

    const pdf = await reportPdf(viewReport(saved), {
      companyName: "Bursa Elektrik",
      version: 1,
      date: new Date(),
      validUntil: row.tokenExpiresAt,
      draft: false,
    });
    expect(Buffer.from(pdf).subarray(0, 5).toString()).toBe("%PDF-");

    // Düzeltme: yeni sürüm, içerik kopyalanır
    const v2 = await ensureDraft(leadId, staffId);
    expect(v2.version).toBe(2);
    expect(contentOf(v2).summary).toBe("Ürünleriniz uygun görünüyor.");

    // Süresi dolan bağlantı açılmaz
    await db().eligibilityReport.update({
      where: { id: draft.id },
      data: { tokenExpiresAt: new Date(Date.now() - 1000) },
    });
    expect(await reportByToken(sent.token)).toBeNull();
  });
});
