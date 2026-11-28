import { describe, expect, it } from "vitest";
import { a2mUrl, taricUrl } from "./tariff";

describe("resmî sorgu bağlantıları", () => {
  it("Access2Markets ve TARIC", () => {
    expect(a2mUrl("630210")).toBe(
      "https://trade.ec.europa.eu/access-to-markets/en/results?product=630210&origin=TR&destination=DE",
    );
    const t = new URL(taricUrl("6302100000", "TR", new Date("2026-11-28T10:00:00Z")));
    expect(t.pathname).toBe("/taxation_customs/dds2/taric/measures.jsp");
    expect(t.searchParams.get("Taric")).toBe("6302100000");
    expect(t.searchParams.get("Area")).toBe("TR");
    expect(t.searchParams.get("SimDate")).toBe("20261128");
  });
});
