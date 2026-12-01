import { describe, expect, it } from "vitest";
import { findForbidden } from "@avrupadasat/core/compliance";
import { generalFaq } from "./faq";
import * as home from "./home";
import { guides } from "./guides";
import { landings } from "./landings";
import { legal } from "./legal";
import { services } from "./services";

const corpus = {
  faq: JSON.stringify(generalFaq),
  home: JSON.stringify(home),
  guides: JSON.stringify(guides),
  landings: JSON.stringify(landings),
  legal: JSON.stringify(legal),
  services: JSON.stringify(services),
};

describe("yasak ifadeler (CLAUDE.md § 7c)", () => {
  it("tespit Türkçe büyük/küçük harf duyarsız", () => {
    expect(findForbidden("Avrupa'da GÜMRÜKSÜZ SATIŞ fırsatı")).toEqual(["gümrüksüz satış"]);
    expect(findForbidden("Bakanlık  Onaylı program")).toEqual(["bakanlık onaylı"]);
    expect(findForbidden("Uygun firmalar için rehberlik")).toEqual([]);
  });

  it.each(Object.entries(corpus))("%s içeriğinde yasak ifade yok", (_, text) => {
    expect(findForbidden(text)).toEqual([]);
  });
});
