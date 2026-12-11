import { afterAll, describe, expect, it } from "vitest";
import { viewReport } from "@avrupadasat/core/eligibility";
import type { AiProvider } from "./ai";
import { db } from "./db";
import {
  applyResearchEdits,
  contentOf,
  ensureDraft,
  requestScenarioQuote,
  saveReport,
  sendReport,
  tariffFor,
} from "./eligibility";
import { allowedHost, researchPrompt, researchReport, sanitizeResearch } from "./import-research";
import { submitLead } from "./leads";
import { reportPdf } from "./report-pdf";

describe("araştırma çıktısının doğrulanması", () => {
  const found = [
    { url: "https://www.zoll.de/DE/a.html", title: "Zoll A" },
    { url: "https://evil.example.com/x", title: "Kötü" },
  ];

  it("yalnız aramada dönen ve izinli alan adındaki kaynaklar kalır", () => {
    const out = sanitizeResearch(
      JSON.stringify({
        items: [
          {
            topic: "customs",
            title: "A.TR",
            finding: "Bulgu",
            level: "gerekli",
            sources: ["https://www.zoll.de/DE/a.html#x", "https://uydurma.zoll.de/yok"],
          },
          {
            topic: "uydurma",
            title: "Kaynaksız",
            finding: "Bulgu",
            level: "gerekli",
            sources: ["https://evil.example.com/x"],
          },
        ],
        openQuestions: ["Malzeme?"],
      }),
      found,
    )!;
    expect(out.items[0]!.sources).toEqual([
      { url: "https://www.zoll.de/DE/a.html", title: "Zoll A" },
    ]);
    expect(out.items[0]!.include).toBe(false);
    // Kaynaksız madde "kontrol" düzeyine iner, bilinmeyen konu "other" olur
    expect(out.items[1]).toMatchObject({ topic: "other", level: "kontrol", sources: [] });
    expect(out.openQuestions).toEqual(["Malzeme?"]);
  });

  it("JSON olmayan yanıt reddedilir", () => {
    expect(sanitizeResearch("Üzgünüm, bulamadım.", found)).toBeNull();
  });

  it("izinli alan adı denetimi", () => {
    expect(allowedHost("https://eur-lex.europa.eu/x")).toBe(true);
    expect(allowedHost("https://www.ihk.de/stuttgart")).toBe(true);
    expect(allowedHost("http://www.zoll.de/")).toBe(false);
    expect(allowedHost("https://zoll.de.evil.com/")).toBe(false);
    expect(allowedHost("https://notzoll.de/")).toBe(false);
  });

  it("ekip düzenlemeleri: boş metin eskisini korur, onay işareti uygulanır", () => {
    const r = applyResearchEdits(
      {
        model: "m",
        at: "2026-12-05T00:00:00Z",
        demo: false,
        openQuestions: [],
        items: [
          {
            topic: "product",
            title: "Eski",
            finding: "Eski bulgu",
            level: "muhtemel",
            sources: [],
            include: false,
          },
        ],
      },
      [{ include: true, title: "", finding: "Yeni bulgu", level: "gerekli" }],
    );
    expect(r!.items[0]).toMatchObject({
      include: true,
      title: "Eski",
      finding: "Yeni bulgu",
      level: "gerekli",
    });
  });
});

describe("TARIC özeti", () => {
  it("Türk GTİP'i (12 hane) TARIC'te bulunur ve Gümrük Birliği oranı gelir", async () => {
    const t = await tariffFor("6302.21.00.00.00", new Date("2026-12-05"));
    expect(t).not.toBeNull();
    expect(t!.code).toBe("6302210000");
    expect(t!.headline?.duty).toBeTruthy();
    expect(t!.dataMonth).toMatch(/2026/);
  });
  it("geçersiz veya bulunamayan GTİP null döner", async () => {
    expect(await tariffFor("12")).toBeNull();
    expect(await tariffFor("9999")).toBeNull();
  });
});

const run = `res${Date.now()}`;
const email = `${run}@firma.com.tr`;

describe.skipIf(!process.env.DATABASE_URL)("rapor: GTİP ve araştırma akışı", () => {
  afterAll(async () => {
    await db().lead.deleteMany({ where: { email } });
    await db().user.deleteMany({ where: { email: { startsWith: run } } });
  });

  it("talepteki ürün/GTİP rapora geçer; kayıtta TARIC ve kurallar eklenir; araştırma onaylı maddeyle müşteriye görünür", async () => {
    const staffId = (
      await db().user.create({
        data: { email: `${run}-s@ornek.de`, name: "S", staffRole: "SALES" },
      })
    ).id;
    const lead = await submitLead(
      {
        companyName: "Denizli Tekstil",
        email,
        phone: "+90 258 000 00 00",
        category: "tekstil",
        consentKvkk: true,
        profile: {
          channels: ["amazon"],
          product: "Pamuklu nevresim takımı",
          gtip: "6302.21.00.00.00",
        },
      },
      `198.51.100.${Date.now() % 200}`,
    );
    if (!lead.ok) throw new Error("talep");
    const draft = await ensureDraft(lead.leadId, staffId);
    const c0 = contentOf(draft);
    expect(c0.product).toMatchObject({
      description: "Pamuklu nevresim takımı",
      gtip: "6302.21.00.00.00",
    });

    const saved = await saveReport(draft.id, { ...c0, summary: "Özet" }, staffId);
    expect(saved.ok).toBe(true);
    const c1 = contentOf(
      await db().eligibilityReport.findUniqueOrThrow({ where: { id: draft.id } }),
    );
    expect(c1.tariff?.code).toBe("6302210000");
    expect(c1.checklist.map((i) => i.id)).toEqual(
      expect.arrayContaining(["customs-atr", "textile"]),
    );
    expect(c1.checklist.some((i) => i.id === "customs")).toBe(false);
    // TARIC'teki yüzde oran boş vergi alanına yazılır
    expect(c1.customs.dutyRatePct).not.toBeNull();

    let prompt = "";
    const fake: AiProvider = {
      name: "test",
      complete: async () => "",
      research: async (_s, u) => {
        prompt = u;
        return {
          text: JSON.stringify({
            items: [
              {
                topic: "product",
                title: "Tekstil etiketi",
                finding: "Lif bileşimi Almanca etikette belirtilir.",
                level: "gerekli",
                sources: ["https://eur-lex.europa.eu/eli/reg/2011/1007/oj"],
              },
            ],
            openQuestions: [],
          }),
          sources: [
            { url: "https://eur-lex.europa.eu/eli/reg/2011/1007/oj", title: "VO 1007/2011" },
          ],
        };
      },
    };
    const r = await researchReport(draft.id, staffId, fake);
    expect(r).toEqual({ ok: true, count: 1 });
    expect(prompt).toContain("<product>Pamuklu nevresim takımı</product>");
    expect(prompt).toContain("TARIC 6302210000");

    const c2 = contentOf(
      await db().eligibilityReport.findUniqueOrThrow({ where: { id: draft.id } }),
    );
    expect(viewReport(c2).findings).toHaveLength(0); // onaysız madde görünmez
    await saveReport(draft.id, c2, staffId, [
      { include: true, title: "", finding: "", level: "gerekli" },
    ]);
    const c3 = contentOf(
      await db().eligibilityReport.findUniqueOrThrow({ where: { id: draft.id } }),
    );
    const v = viewReport(c3);
    expect(v.findings).toHaveLength(1);
    expect(v.steps.length).toBeGreaterThan(4);
    const pdf = await reportPdf(v, {
      companyName: "Denizli Tekstil",
      version: 1,
      date: new Date(),
      validUntil: null,
      draft: true,
    });
    expect(pdf.byteLength).toBeGreaterThan(2000);
  });

  it("demo araştırma bulgusu işaretliyse rapor gönderilmez (demo ortamı dışında)", async () => {
    const staff = await db().user.findFirstOrThrow({ where: { email: `${run}-s@ornek.de` } });
    const lead = await submitLead(
      {
        companyName: "Demo Bulgu",
        email,
        phone: "+90 212 000 00 01",
        category: "tekstil",
        consentKvkk: true,
        profile: { gtip: "6302" },
      },
      `198.51.100.${(Date.now() + 3) % 200}`,
    );
    if (!lead.ok) throw new Error("talep");
    const d = await ensureDraft(lead.leadId, staff.id);
    expect(await researchReport(d.id, staff.id, (await import("./ai")).mockProvider)).toMatchObject(
      { ok: true },
    );
    const c = contentOf(await db().eligibilityReport.findUniqueOrThrow({ where: { id: d.id } }));
    await saveReport(d.id, { ...c, summary: "Özet" }, staff.id, [
      { include: true, title: "", finding: "", level: "kontrol" },
    ]);
    const prev = process.env.DEMO_ENVIRONMENT;
    delete process.env.DEMO_ENVIRONMENT;
    try {
      expect(await sendReport(d.id, staff.id)).toMatchObject({
        ok: false,
        error: expect.stringContaining("Demo araştırma"),
      });
    } finally {
      if (prev !== undefined) process.env.DEMO_ENVIRONMENT = prev;
    }
  });

  it("ürün bilgisi yoksa araştırma başlamaz", async () => {
    const staff = await db().user.findFirstOrThrow({ where: { email: `${run}-s@ornek.de` } });
    const lead = await submitLead(
      {
        companyName: "Boş Ürün",
        email,
        phone: "+90 212 000 00 00",
        category: "diger",
        consentKvkk: true,
      },
      `198.51.100.${(Date.now() + 7) % 200}`,
    );
    if (!lead.ok) throw new Error("talep");
    const d = await ensureDraft(lead.leadId, staff.id);
    expect(await researchReport(d.id, staff.id)).toMatchObject({ ok: false });
    expect(researchPrompt(contentOf(d))).toContain("No TARIC data");
  });
});

describe.skipIf(!process.env.DATABASE_URL)("rapor: senaryolar ve teklif isteği", () => {
  const run2 = `off${Date.now()}`;
  const email2 = `${run2}@firma.com.tr`;
  afterAll(async () => {
    await db().lead.deleteMany({ where: { email: email2 } });
    await db().user.deleteMany({ where: { email: { startsWith: run2 } } });
  });

  it("yeni raporda varsayılan senaryo; müşteri senaryo için teklif ister, ekip bildirim alır", async () => {
    const staff = await db().user.create({
      data: { email: `${run2}-s@ornek.de`, name: "Satış", staffRole: "SALES" },
    });
    const lead = await submitLead(
      {
        companyName: "Kayseri Mobilya",
        email: email2,
        phone: "+90 352 000 00 00",
        category: "mobilya",
        consentKvkk: true,
        profile: { channels: ["amazon"] },
      },
      `192.0.2.${Date.now() % 200}`,
    );
    if (!lead.ok) throw new Error("talep");
    const d = await ensureDraft(lead.leadId, staff.id);
    const c = contentOf(d);
    expect(c.offer?.recommended).toBe("UG");
    const v = viewReport(c);
    expect(v.offer!.scenarios).toHaveLength(3);
    expect(v.offer!.marketplaces[0]!.requirements).toContain("LUCID ambalaj kayıt numarası");

    await saveReport(d.id, { ...c, summary: "Özet" }, staff.id);
    const sent = await sendReport(d.id, staff.id);
    if (!sent.ok) throw new Error(sent.error);

    expect(await requestScenarioQuote("yok", "UG", null)).toMatchObject({ ok: false });
    expect(await requestScenarioQuote(sent.token, "XYZ", null)).toMatchObject({ ok: false });
    expect(await requestScenarioQuote(sent.token, "VAT_ONLY", "192.0.2.1")).toEqual({ ok: true });
    const note = await db().notification.findFirst({
      where: { userId: staff.id, type: "report.quote_requested" },
    });
    expect(note?.title).toContain("Kayseri Mobilya");
    expect(note?.href).toBe(`/admin/talepler/${lead.leadId}`);

    const pdf = await reportPdf(
      viewReport(
        contentOf(await db().eligibilityReport.findUniqueOrThrow({ where: { id: d.id } })),
      ),
      {
        companyName: "Kayseri Mobilya",
        version: 1,
        date: new Date(),
        validUntil: null,
        draft: false,
      },
    );
    expect(pdf.byteLength).toBeGreaterThan(2000);
  });
});
