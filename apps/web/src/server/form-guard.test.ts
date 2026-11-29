import { afterEach, describe, expect, it, vi } from "vitest";
import { guardForm } from "./form-guard";

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe("form koruması", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("bal küpü doluysa bot; anahtar yoksa geçer", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    expect(await guardForm(fd({ website: "http://spam" }), null)).toBe("bot");
    expect(await guardForm(fd({ email: "a@b.co" }), null)).toBe("ok");
  });

  it("anahtar varsa jeton zorunlu ve Cloudflare doğrulaması sonucu belirleyici", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    expect(await guardForm(fd({}), "1.2.3.4")).toBe("challenge_failed");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ success: true })),
    );
    expect(await guardForm(fd({ "cf-turnstile-response": "tok" }), "1.2.3.4")).toBe("ok");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ success: false })),
    );
    expect(await guardForm(fd({ "cf-turnstile-response": "tok" }), "1.2.3.4")).toBe(
      "challenge_failed",
    );
  });
});
