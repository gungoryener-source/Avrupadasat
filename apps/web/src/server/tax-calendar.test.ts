import { describe, expect, it } from "vitest";
import { buildTaxSchedule } from "./tax-calendar";

const NOV = new Date(Date.UTC(2026, 10, 29));

describe("otomatik beyan takvimi", () => {
  it("aylık: 12 KDV ön beyanı (ertesi ayın 10'u) + yıllık beyan", () => {
    const s = buildTaxSchedule(NOV, { frequency: "MONTHLY", intraEuSupplies: false });
    const va = s.filter((x) => x.kind === "UST_VA");
    expect(va).toHaveLength(12);
    expect(va[0]).toMatchObject({ period: "2026-11" });
    expect(va[0]!.dueAt.toISOString().slice(0, 10)).toBe("2026-12-10");
    expect(va.at(-1)!.period).toBe("2027-10");
    expect(
      s
        .find((x) => x.kind === "UST_JAHR")
        ?.dueAt.toISOString()
        .slice(0, 10),
    ).toBe("2027-07-31");
    expect(s.some((x) => x.kind === "ZM")).toBe(false);
  });
  it("çeyreklik ve AB içi satışta ZM", () => {
    const s = buildTaxSchedule(NOV, { frequency: "QUARTERLY", intraEuSupplies: true });
    const va = s.filter((x) => x.kind === "UST_VA");
    expect(va.map((x) => x.period)).toEqual(["2026-Q4", "2027-Q1", "2027-Q2", "2027-Q3"]);
    expect(va[0]!.dueAt.toISOString().slice(0, 10)).toBe("2027-01-10");
    expect(s.filter((x) => x.kind === "ZM")).toHaveLength(12);
  });
});
