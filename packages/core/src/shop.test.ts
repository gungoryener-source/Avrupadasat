import { describe, expect, it } from "vitest";
import {
  cartTotals,
  checkoutInput,
  parseCart,
  serializeCart,
  shopProblems,
  storeEnabled,
} from "./shop";

describe("mağaza bayrağı", () => {
  it("varsayılan kapalı; STORE_ENABLED=1 açar, 0 demoda da kapatır", () => {
    expect(storeEnabled({} as NodeJS.ProcessEnv)).toBe(false);
    expect(storeEnabled({ STORE_ENABLED: "1" } as NodeJS.ProcessEnv)).toBe(true);
    expect(storeEnabled({ STORE_ENABLED: "0", DEMO_ENVIRONMENT: "1" } as NodeJS.ProcessEnv)).toBe(
      false,
    );
  });
});

describe("sepet", () => {
  it("bozuk çerez boş sepet; satırlar birleşir ve sınırlanır", () => {
    expect(parseCart("x")).toEqual([]);
    expect(parseCart('{"a":1}')).toEqual([]);
    const c = parseCart(
      JSON.stringify([
        { v: "abcdefgh12", q: 4 },
        { v: "abcdefgh12", q: 9 },
        { v: "<script>", q: 1 },
      ]),
    );
    expect(c).toEqual([{ variantId: "abcdefgh12", quantity: 10 }]);
    expect(parseCart(serializeCart(c))).toEqual(c);
  });
  it("kargo eşiği ve KDV (dahil)", () => {
    const l = (unitCents: number, quantity = 1) => ({
      variantId: "x",
      sku: "x",
      title: "x",
      quantity,
      unitCents,
    });
    expect(cartTotals([l(1990)])).toEqual({
      subtotalCents: 1990,
      shippingCents: 490,
      totalCents: 2480,
      vatCents: 396,
    });
    expect(cartTotals([l(2500, 2)]).shippingCents).toBe(0);
    expect(cartTotals([]).totalCents).toBe(0);
  });
});

describe("ödeme formu ve yayın kuralları", () => {
  it("yalnız Almanya, 5 haneli PLZ, AGB onayı", () => {
    const ok = {
      firstName: "Anna",
      lastName: "Schmidt",
      email: "anna@example.de",
      street: "Musterstr. 1",
      zip: "10115",
      city: "Berlin",
      country: "DE",
      acceptTerms: true,
    };
    expect(checkoutInput.safeParse(ok).success).toBe(true);
    expect(checkoutInput.safeParse({ ...ok, country: "AT" }).success).toBe(false);
    expect(checkoutInput.safeParse({ ...ok, zip: "1010" }).success).toBe(false);
    expect(checkoutInput.safeParse({ ...ok, acceptTerms: false }).success).toBe(false);
  });
  it("gıda/kozmetik/elektronik, Almanca içerik ve AB sorumlu kişi şartları", () => {
    const p = {
      status: "APPROVED",
      category: "tekstil",
      titleDe: "Handtuch",
      descriptionDe: "Baumwolle",
      gpsrResponsible: "X GmbH",
      images: [{}],
    };
    expect(shopProblems(p)).toEqual([]);
    expect(shopProblems({ ...p, category: "gida" })).toHaveLength(1);
    expect(shopProblems({ ...p, titleDe: null, gpsrResponsible: null })).toHaveLength(2);
  });
});
