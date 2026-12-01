import { afterAll, describe, expect, it } from "vitest";
import { appointmentIcs, requestAppointment } from "./appointments";
import { db } from "./db";
import { runFollowUps, unsubscribe, unsubscribeToken, verifyUnsubscribe } from "./followups";
import { submitLead } from "./leads";
import { offlineConversions } from "./offline-conversions";
import { acceptQuote, askQuoteQuestion, createQuote, sendQuote } from "./quotes";

const run = `fu${Date.now()}`;
const D = 86_400_000;
const emails = [`${run}-a@firma.com.tr`, `${run}-b@firma.com.tr`, `${run}-c@firma.com.tr`];
const nextWeekday = () => {
  const d = new Date(Date.now() + 2 * D);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setTime(d.getTime() + D);
  return d.toISOString().slice(0, 10);
};

async function lead(email: string, marketingConsent: boolean, gclid?: string) {
  const r = await submitLead(
    {
      companyName: `Firma ${email.slice(-14, -12)}`,
      email,
      phone: "+90 212 000 00 00",
      category: "tekstil",
      consentKvkk: true,
      marketingConsent,
      attribution: gclid ? { gclid } : {},
    },
    `198.18.0.${Math.floor(Math.random() * 200)}`,
  );
  if (!r.ok) throw new Error("talep");
  return r.leadId;
}

describe.skipIf(!process.env.DATABASE_URL)("takip, randevu, çevrimdışı dönüşüm", () => {
  let staffId: string;
  afterAll(async () => {
    const leads = await db().lead.findMany({ where: { email: { in: emails } } });
    const tenantIds = leads.map((l) => l.tenantId).filter(Boolean) as string[];
    await db().appointment.deleteMany({ where: { email: { in: emails } } });
    await db().contract.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await db().quote.deleteMany({ where: { leadId: { in: leads.map((l) => l.id) } } });
    await db().lead.deleteMany({ where: { email: { in: emails } } });
    await db().tenant.deleteMany({ where: { id: { in: tenantIds } } });
    await db().user.deleteMany({ where: { email: { in: [...emails, `${run}-s@ornek.de`] } } });
  });

  it("izinli talep: teklif sonrası dizi; soru diziyi durdurur", async () => {
    staffId = (
      await db().user.create({
        data: { email: `${run}-s@ornek.de`, name: "S", staffRole: "SALES" },
      })
    ).id;
    const id = await lead(emails[0]!, true);
    const q = await createQuote({
      leadId: id,
      packageCode: "OPERASYON",
      companyForm: "NONE",
      actorUserId: staffId,
    });
    const token = await sendQuote(q.id, staffId);
    const l = await db().lead.findUniqueOrThrow({ where: { id } });
    expect(l).toMatchObject({ followUpKind: "quote", followUpStep: 0 });

    expect(await runFollowUps(new Date(Date.now() + 1 * D))).toBe(0);
    await runFollowUps(new Date(Date.now() + 2 * D + 60_000));
    expect((await db().lead.findUniqueOrThrow({ where: { id } })).followUpStep).toBe(1);
    // Aynı gün tekrar çalışınca ikinci kez gönderilmez
    await runFollowUps(new Date(Date.now() + 2 * D + 120_000));
    const evs = await db().outboxEvent.findMany({
      where: { type: "followup.due.v1", payload: { path: ["leadId"], equals: id } },
    });
    expect(evs).toHaveLength(1);
    expect(evs[0]!.payload).toMatchObject({ kind: "quote", step: 1 });

    await askQuoteQuestion(token, "Kurulum ne kadar sürer?", null);
    expect((await db().lead.findUniqueOrThrow({ where: { id } })).followUpStoppedAt).not.toBeNull();
    await runFollowUps(new Date(Date.now() + 8 * D));
    expect((await db().lead.findUniqueOrThrow({ where: { id } })).followUpStep).toBe(1);
  });

  it("izinsiz talep: yalnız teklif süresi hatırlatması; abonelikten çıkış", async () => {
    const id = await lead(emails[1]!, false, `g-${run}`);
    const q = await createQuote({
      leadId: id,
      packageCode: "OPERASYON",
      companyForm: "NONE",
      actorUserId: staffId,
    });
    const token = await sendQuote(q.id, staffId);
    await runFollowUps(new Date(Date.now() + 2 * D + 60_000));
    expect((await db().lead.findUniqueOrThrow({ where: { id } })).followUpStep).toBe(0);
    await runFollowUps(new Date(q.validUntil.getTime() - 1 * D));
    const l = await db().lead.findUniqueOrThrow({ where: { id } });
    expect(l.expiryNoticeSentAt).not.toBeNull();

    const t = unsubscribeToken(id);
    expect(verifyUnsubscribe(t)).toBe(id);
    expect(verifyUnsubscribe(`${id}.sahte`)).toBeNull();
    expect(await unsubscribe(t)).toBe(true);
    expect((await db().lead.findUniqueOrThrow({ where: { id } })).unsubscribedAt).not.toBeNull();

    // Kazanılan, gclid'li talep çevrimdışı dönüşüm CSV'sinde ilk yıl değeriyle
    const acc = await acceptQuote(
      token,
      {
        signerName: "Ali Veli",
        legalName: "Firma Ltd",
        address: "Organize Sanayi 1, Bursa",
        authorized: true,
        terms: true,
      },
      null,
    );
    expect(acc.ok).toBe(true);
    const { header, rows } = await offlineConversions("won", 1);
    expect(header[0]).toBe("Google Click ID");
    const row = rows.find((r) => r[0] === `g-${run}`);
    expect(row?.[1]).toBe("Kazanilan musteri");
    expect(row?.[3]).toBe(((q.oneTimeCents + 12 * q.monthlyCents) / 100).toFixed(2));
    expect(row?.[4]).toBe("EUR");
  });

  it("randevu: doğrulama, talebe bağlanma, takip durur, .ics", async () => {
    const id = await lead(emails[2]!, true);
    await db().lead.update({
      where: { id },
      data: { followUpKind: "report", followUpAnchorAt: new Date(), status: "REPORT_SENT" },
    });
    const bad = await requestAppointment(
      {
        name: "Ay",
        company: "F",
        email: "x",
        phone: "1",
        preferredOn: "2020-01-01",
        slot: "03:00",
        consentKvkk: false,
      },
      {},
      null,
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok && bad.reason === "invalid")
      expect(Object.keys(bad.fieldErrors).sort()).toEqual(
        ["company", "consentKvkk", "email", "name", "phone", "slot"].sort(),
      );
    const day = nextWeekday();
    const r = await requestAppointment(
      {
        name: "Ayşe Kaya",
        company: "Firma C",
        email: emails[2]!.toUpperCase(),
        phone: "+90 212 000 00 00",
        preferredOn: day,
        slot: "10:00",
        topic: "Depo fiyatları",
        consentKvkk: true,
      },
      { utmSource: "linkedin" },
      `198.18.1.${Math.floor(Math.random() * 200)}`,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const a = await db().appointment.findUniqueOrThrow({ where: { id: r.id } });
    expect(a).toMatchObject({ leadId: id, slot: "10:00", status: "REQUESTED", email: emails[2] });
    expect((await db().lead.findUniqueOrThrow({ where: { id } })).followUpStoppedAt).not.toBeNull();
    expect(r.ics).toContain("BEGIN:VEVENT");
    expect(r.ics).toBe(
      appointmentIcs({ id: r.id, preferredOn: day, slot: "10:00", company: "Firma C" }).replace(
        /DTSTAMP:\S+/,
        r.ics.match(/DTSTAMP:\S+/)![0],
      ),
    );
    expect(
      await db().outboxEvent.count({
        where: {
          type: "appointment.requested.v1",
          payload: { path: ["appointmentId"], equals: r.id },
        },
      }),
    ).toBe(1);
  });
});

describe("Google Ads CSV biçimi", () => {
  it("virgülle ayrılmış, BOM yok, gerekirse tırnaklı", async () => {
    const { googleAdsCsv } = await import("./offline-conversions");
    const out = googleAdsCsv(["A", "B"], [["x,y", 'q"z']]);
    expect(out).toBe('A,B\r\n"x,y","q""z"\r\n');
  });
});
