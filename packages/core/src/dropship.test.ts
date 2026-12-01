import { describe, expect, it } from "vitest";
import { customsNotice, splitOrderLines } from "./dropship";

describe("dropship", () => {
  it("satırlar depo ve tedarikçilere ayrılır", () => {
    const lines = [
      { sku: "A", quantity: 1, priceCents: 100 },
      { sku: "B", quantity: 2, priceCents: 200 },
      { sku: "C", quantity: 1, priceCents: 300 },
    ];
    const r = splitOrderLines(
      lines,
      new Map([
        ["B", "s1"],
        ["C", "s2"],
      ]),
    );
    expect(r.warehouse.map((l) => l.sku)).toEqual(["A"]);
    expect([...r.bySupplier.entries()].map(([k, v]) => [k, v.map((l) => l.sku)])).toEqual([
      ["s1", ["B"]],
      ["s2", ["C"]],
    ]);
    expect(splitOrderLines(lines, new Map()).bySupplier.size).toBe(0);
  });

  it("gümrük notu 150 € eşiğine göre", () => {
    expect(customsNotice(15_000)).toContain("IOSS");
    expect(customsNotice(15_001)).toContain("standart gümrük beyanı");
  });
});
