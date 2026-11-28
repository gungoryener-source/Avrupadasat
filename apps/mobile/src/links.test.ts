import { describe, expect, it } from "vitest";
import { classifyUrl, safePath } from "./links";

const SITE = "https://avrupadasat-demo.vercel.app";

describe("bağlantı kuralı", () => {
  it("site içi adresler uygulamada açılır", () => {
    expect(classifyUrl(`${SITE}/panel`, SITE)).toBe("inside");
    expect(classifyUrl(`${SITE}/api/etiket?u=x:1`, SITE)).toBe("inside");
    expect(classifyUrl("about:blank", SITE)).toBe("inside");
  });
  it("dış adresler ve iletişim bağlantıları dışarıda açılır", () => {
    expect(classifyUrl("https://www.dhl.de/de/privatkunden.html", SITE)).toBe("external");
    expect(classifyUrl("https://avrupadasat-demo.vercel.app.evil.com/", SITE)).toBe("external");
    expect(classifyUrl("http://avrupadasat-demo.vercel.app/panel", SITE)).toBe("external");
    expect(classifyUrl("tel:+491234", SITE)).toBe("external");
    expect(classifyUrl("mailto:a@b.de", SITE)).toBe("external");
  });
  it("tehlikeli şemalar engellenir", () => {
    expect(classifyUrl("javascript:alert(1)", SITE)).toBe("block");
    expect(classifyUrl("file:///etc/hosts", SITE)).toBe("block");
    expect(classifyUrl("intent://scan/#Intent;scheme=x;end", SITE)).toBe("block");
    expect(classifyUrl("bozuk", SITE)).toBe("block");
  });
  it("derin bağlantı yolu yalnız site içi olabilir", () => {
    expect(safePath("/panel/stok", SITE)).toBe(`${SITE}/panel/stok`);
    expect(safePath("//evil.com/x", SITE)).toBeNull();
    expect(safePath("https://evil.com", SITE)).toBeNull();
    expect(safePath(42, SITE)).toBeNull();
  });
});
