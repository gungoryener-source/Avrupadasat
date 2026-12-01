import { PDFDict, PDFDocument, PDFName } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import {
  creditInvoice,
  draftInvoice,
  encryptLegacyInvoices,
  invoiceAmounts,
  issueInvoice,
  monthlyDraftRun,
  withAmounts,
} from "./billing";
import { datevCsv } from "./exports";
import { invoiceDocument } from "./invoice-doc";

const run = `inv${Date.now()}`;
let T: string;
const period = "2031-03";

describe.skipIf(!process.env.DATABASE_URL)(
  "fatura: KDV türü, iptal faturası, e-fatura, aylık çalışma",
  () => {
    beforeAll(async () => {
      T = (
        await db().tenant.create({
          data: {
            name: "Yıldız",
            slug: `${run}-t`,
            legalName: "Yıldız Tekstil A.Ş.",
            businessAddress: "Atatürk Cad. 5, 34000 İstanbul, Türkiye",
            packageCode: "OPERASYON",
            status: "ACTIVE",
            vatMode: "EU_REVERSE_CHARGE",
          },
        })
      ).id;
    });
    afterAll(async () => {
      await db().auditLog.deleteMany({ where: { tenantId: T } });
      await db().outboxEvent.deleteMany({ where: { tenantId: T } });
      await db().invoice.updateMany({ where: { tenantId: T }, data: { correctsId: null } });
      await db().tenant.delete({ where: { id: T } });
    });

    it("ters yüklemede USt-IdNr olmadan kesilmez; AB dışıda KDV sıfır ve not", async () => {
      const d = await draftInvoice(T, period, "u");
      expect(d.vatRatePct).toBe(0);
      await expect(issueInvoice(d.id, "u")).rejects.toThrow(/USt-IdNr/);
      await db().tenant.update({ where: { id: T }, data: { vatMode: "NON_EU_NOT_TAXABLE" } });
      const issued = await issueInvoice((await draftInvoice(T, period, "u")).id, "u");
      expect(issued).toMatchObject({
        status: "ISSUED",
        vatMode: "NON_EU_NOT_TAXABLE",
        vatCents: 0,
      });
      expect(issued.grossCents).toBe(issued.netCents);
      const full = await db().invoice.findUniqueOrThrow({
        where: { id: issued.id },
        include: { tenant: true },
      });
      const { pdf, xml } = await invoiceDocument(full);
      expect(Buffer.from(pdf).subarray(0, 4).toString()).toBe("%PDF");
      // XML gömülü dosya olarak katalogda (Names → EmbeddedFiles)
      const loaded = await PDFDocument.load(pdf);
      const names = loaded.catalog.lookup(PDFName.of("Names"), PDFDict);
      expect(names.lookup(PDFName.of("EmbeddedFiles"))).toBeTruthy();
      expect(xml).toContain("<ram:CategoryCode>O</ram:CategoryCode>");
      expect(xml).toContain("Yıldız Tekstil A.Ş.");
    });

    it("iptal faturası: eksi tutar, G serisi, asıl VOID; ikinci kez iptal yok; yeni fatura kesilebilir", async () => {
      const orig = await db().invoice.findFirstOrThrow({
        where: { tenantId: T, kind: "INVOICE", status: "ISSUED" },
      });
      await expect(creditInvoice(orig.id, "x", "u")).rejects.toThrow(/neden/);
      const c = await creditInvoice(orig.id, "Yanlış palet sayısı", "u");
      expect(c.number).toMatch(/^AS-G-\d{4}-\d{5}$/);
      expect(c.grossCents).toBe(-invoiceAmounts(orig).grossCents);
      expect(c.correctsId).toBe(orig.id);
      expect((await db().invoice.findUniqueOrThrow({ where: { id: orig.id } })).status).toBe(
        "VOID",
      );
      await expect(creditInvoice(orig.id, "Tekrar deneme", "u")).rejects.toThrow();
      const d2 = await draftInvoice(T, period, "u");
      expect(d2.status).toBe("DRAFT");
      expect(d2.id).not.toBe(orig.id);
      const doc = await invoiceDocument(
        await db().invoice.findUniqueOrThrow({ where: { id: c.id }, include: { tenant: true } }),
      );
      expect(doc.xml).toContain("<ram:TypeCode>381</ram:TypeCode>");
      expect(doc.xml).toContain(`<ram:IssuerAssignedID>${orig.number}</ram:IssuerAssignedID>`);
    });

    it("DATEV: iptal faturası Haben (H), asıl fatura Soll (S)", async () => {
      const now = new Date();
      const p = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
      const { csv } = await datevCsv(p);
      const mine = csv.split("\n").filter((l) => l.includes("Yıldız"));
      expect(mine.some((l) => /;H;/.test(l) && l.includes("Storno"))).toBe(true);
      expect(mine.some((l) => /;S;/.test(l))).toBe(true);
    });

    it("eski düz kayıt okunur ve şifrelenir; aylık çalışma taslak ve görev açar", async () => {
      const legacy = await db().invoice.create({
        data: {
          tenantId: T,
          period: "2030-01",
          lines: [{ code: "X", description: "Alt", quantity: 1, unitCents: 100, totalCents: 100 }],
          netCents: 100,
          vatRatePct: 19,
          vatCents: 19,
          grossCents: 119,
        },
      });
      expect(withAmounts(legacy).grossCents).toBe(119);
      expect(await encryptLegacyInvoices()).toBeGreaterThanOrEqual(1);
      const after = await db().invoice.findUniqueOrThrow({ where: { id: legacy.id } });
      expect(after.grossCents).toBeNull();
      expect(invoiceAmounts(after).grossCents).toBe(119);
      const r = await monthlyDraftRun(new Date("2031-05-01T05:00:00Z"));
      expect(r.period).toBe("2031-04");
      const task = await db().task.findFirst({
        where: { tenantId: T, systemKey: "invoice:2031-04" },
      });
      expect(task).toMatchObject({ customerVisible: false, category: "FATURA" });
      await monthlyDraftRun(new Date("2031-05-01T06:00:00Z"));
      expect(await db().task.count({ where: { tenantId: T, systemKey: "invoice:2031-04" } })).toBe(
        1,
      );
    });
  },
);
