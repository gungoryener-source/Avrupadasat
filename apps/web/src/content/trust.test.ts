import { describe, expect, it } from "vitest";
import { caseStudies, partners, proofStats, team } from "./trust";

describe("güven unsurları yalnız izinli ve kaynaklı", () => {
  it("her kişi, iş ortağı ve vaka için izin referansı var", () => {
    for (const x of [...team, ...partners, ...caseStudies])
      expect(x.consentRef.trim()).not.toBe("");
    for (const c of caseStudies) expect(c.approvedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("kanıt sayılarının kaynağı belirtilmiş", () => {
    for (const s of proofStats) expect(s.source.trim()).not.toBe("");
  });
});
