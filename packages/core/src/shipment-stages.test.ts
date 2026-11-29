import { describe, expect, it } from "vitest";
import { currentStageName, shipmentProgress } from "./shipment-stages";

describe("sevkiyat aşaması tek kural", () => {
  it("kayıtlı aşama 'şu an'; öncekiler tamam, sonrakiler bekliyor", () => {
    const p = shipmentProgress("AB_GIRIS", false);
    expect(p.find((x) => x.current)?.key).toBe("AB_GIRIS");
    expect(p.filter((x) => x.done).map((x) => x.key)).toEqual(["FABRIKA", "TR_CIKIS"]);
    expect(p.find((x) => x.key === "GUMRUK")).toMatchObject({ done: false, current: false });
    expect(currentStageName("AB_GIRIS", false)).toBe("AB giriş");
  });
  it("depo kabul edildiyse hepsi tamam, 'Stokta'", () => {
    const p = shipmentProgress("DEPO_KABUL", true);
    expect(p.every((x) => x.done)).toBe(true);
    expect(p.some((x) => x.current)).toBe(false);
    expect(currentStageName("DEPO_KABUL", true, "de")).toBe("Eingelagert");
  });
});
