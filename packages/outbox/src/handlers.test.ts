import { describe, expect, it, vi } from "vitest";
import { MAX_ATTEMPTS, processRow, type Ports } from "./handlers";
import type { Mail } from "./templates";

const lead = {
  companyName: "Koza <İpek>",
  email: "info@koza.com.tr",
  phone: "+90 224 000 00 00",
  category: "tekstil",
  consentKvkk: true,
  attribution: {},
};

const row = (over: Partial<Parameters<typeof processRow>[0]> = {}) => ({
  id: "e1",
  type: "lead.submitted.v1",
  tenantId: null,
  payload: lead,
  attempts: 0,
  ...over,
});

function ports(over: Partial<Ports> = {}) {
  const sent: { to: string; mail: Mail }[] = [];
  const p: Ports = {
    appUrl: "https://x.test",
    decrypt: (t) => t.toUpperCase(),
    sendMail: vi.fn(async (to: string, mail: Mail) => void sent.push({ to, mail })),
    tenantRecipients: async () => ["sahip@firma.test"],
    opsRecipients: ["ops@avrupadasat.test"],
    ...over,
  };
  return { p, sent };
}

describe("outbox işleyici", () => {
  it("talep: müşteriye onay, ekibe bildirim; ekip e-postasında müşteri e-postası/telefonu yok; HTML kaçışlı", async () => {
    const { p, sent } = ports();
    expect(await processRow(row(), p)).toEqual({ kind: "done" });
    expect(sent.map((s) => s.to)).toEqual(["info@koza.com.tr", "ops@avrupadasat.test"]);
    const ops = sent[1]!.mail;
    expect(ops.text).not.toContain("info@koza.com.tr");
    expect(ops.text).not.toContain("224");
    expect(sent[0]!.mail.html).toContain("Koza &lt;İpek&gt;");
    expect(sent[0]!.mail.html).not.toContain("<İpek>");
  });

  it("uygunluk raporu: müşteriye çözülmüş rapor bağlantısı ve geçerlilik tarihi", async () => {
    const { p, sent } = ports();
    const r = await processRow(
      row({
        type: "report.sent.v1",
        payload: {
          reportId: "r1",
          companyName: "Koza <İpek>",
          email: "info@koza.com.tr",
          tokenEnc: "tok",
          validUntil: "2026-12-31T10:00:00.000Z",
        },
      }),
      p,
    );
    expect(r).toEqual({ kind: "done" });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.mail.subject).toBe("Avrupa Uygunluk Raporunuz hazır");
    expect(sent[0]!.mail.text).toContain("https://x.test/rapor/TOK");
    expect(sent[0]!.mail.text).toContain("31.12.2026");
    expect(sent[0]!.mail.html).toContain("Koza &lt;İpek&gt;");
  });

  it("sözleşme onay kopyası: sürümler ve onaylı teklif bağlantısı", async () => {
    const { p, sent } = ports();
    const r = await processRow(
      row({
        type: "contract.signed.v1",
        payload: {
          quoteId: "q",
          number: "AS-2026-0001",
          email: "a@b.co",
          companyName: "Koza Ltd",
          signerName: "Ayşe",
          signedAt: "2026-12-01T10:00:00.000Z",
          termsVersion: "2026-11-25-taslak",
          avvVersion: "2026-12-01-taslak",
          tokenEnc: "tok",
        },
      }),
      p,
    );
    expect(r).toEqual({ kind: "done" });
    expect(sent[0]!.mail.subject).toBe("Sözleşme onay kopyanız: AS-2026-0001");
    expect(sent[0]!.mail.text).toContain("https://x.test/teklif/TOK");
    expect(sent[0]!.mail.text).toContain("AVV) 2026-12-01-taslak");
  });

  it("takip ve süre hatırlatması: abonelikten çıkma bağlantısı her e-postada", async () => {
    const base = {
      leadId: "l1",
      email: "a@b.co",
      companyName: "Koza",
      kind: "report",
      step: 1,
      unsubscribeToken: "l1.sig",
    };
    const { p, sent } = ports();
    await processRow(row({ type: "followup.due.v1", payload: base }), p);
    await processRow(
      row({
        type: "followup.due.v1",
        payload: {
          ...base,
          kind: "quote",
          step: 0,
          quoteNumber: "AS-2026-0002",
          validUntil: "2026-12-20T00:00:00.000Z",
        },
      }),
      p,
    );
    expect(sent[0]!.mail.subject).toBe("Uygunluk raporunuzla ilgili sorunuz var mı?");
    expect(sent[0]!.mail.text).toContain("https://x.test/gorusme-planla");
    expect(sent[1]!.mail.subject).toBe("Teklifinizin geçerliliği doluyor: AS-2026-0002");
    for (const s of sent) expect(s.mail.text).toContain("https://x.test/takip-iptal/l1.sig");
  });

  it("dropship: tedarikçiye portal bağlantılı sipariş e-postası", async () => {
    const { p, sent } = ports();
    await processRow(
      row({
        type: "dropship.created.v1",
        payload: {
          dropshipOrderId: "d1",
          supplierEmail: "siparis@usak.test",
          supplierName: "Uşak Halı",
          lines: 2,
          dueBy: "2026-12-04T00:00:00.000Z",
          tokenEnc: "tok",
        },
      }),
      p,
    );
    expect(sent[0]!.to).toBe("siparis@usak.test");
    expect(sent[0]!.mail.text).toContain("https://x.test/tedarikci/TOK");
    expect(sent[0]!.mail.text).toContain("4.12.2026");
  });

  it("davet: çözülmüş bağlantıyla, düz metin ve HTML'de", async () => {
    const { p, sent } = ports();
    const r = await processRow(
      row({
        type: "user.invited.v1",
        payload: { userId: "u", email: "a@b.co", purpose: "INVITE", tokenEnc: "abc" },
      }),
      p,
    );
    expect(r).toEqual({ kind: "done" });
    expect(sent[0]!.mail.subject).toBe("Müşteri panelinize davet edildiniz");
    expect(sent[0]!.mail.text).toContain("https://x.test/sifre/ABC");
    expect(sent[0]!.mail.html).toContain('href="https://x.test/sifre/ABC"');
  });

  it("kayıt adımı, sevkiyat ve fatura olayları firma sahiplerine gider", async () => {
    const { p, sent } = ports();
    await processRow(
      row({
        type: "registration.status_changed.v1",
        tenantId: "t",
        payload: { step: "VERGI_NO", status: "TAMAM" },
      }),
      p,
    );
    await processRow(
      row({
        type: "shipment.status_changed.v1",
        tenantId: "t",
        payload: { shipmentId: "s1", stage: "GUMRUK", at: new Date().toISOString() },
      }),
      p,
    );
    await processRow(
      row({
        type: "invoice.issued.v1",
        tenantId: "t",
        payload: { invoiceId: "i", number: "AS-R-2026-00001", grossCents: 119_00 },
      }),
      p,
    );
    expect(sent.map((s) => s.mail.subject)).toEqual([
      "Kayıt adımı güncellendi: Vergi numarası (Steuernummer)",
      "Sevkiyat güncellemesi: Alman gümrüğü",
      "Yeni fatura: AS-R-2026-00001",
    ]);
    expect(sent.every((s) => s.to === "sahip@firma.test")).toBe(true);
    expect(sent[2]!.mail.text).toContain("€119,00");
  });

  it("SMTP hatasında yeniden dener, limitte bırakır", async () => {
    const { p } = ports({ sendMail: vi.fn().mockRejectedValue(new Error("SMTP kapalı")) });
    expect((await processRow(row(), p)).kind).toBe("retry");
    expect((await processRow(row({ attempts: MAX_ATTEMPTS - 1 }), p)).kind).toBe("dead");
  });

  it("geçersiz yükü yeniden denemeden bırakır; bilinmeyen tür bırakılır", async () => {
    const { p, sent } = ports();
    expect(await processRow(row({ payload: { email: "x" } }), p)).toEqual({
      kind: "dead",
      error: "Geçersiz olay yükü",
    });
    expect((await processRow(row({ type: "x.y.v1" }), p)).kind).toBe("dead");
    expect(sent).toHaveLength(0);
  });
});
