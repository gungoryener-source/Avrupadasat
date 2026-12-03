import { afterEach, describe, expect, it } from "vitest";
import { demoLogins } from "./demo-accounts";

const KEYS = ["DEMO_ENVIRONMENT", "AUTH_2FA_OFF", "DEMO_PASSWORD"] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("demo giriş bilgisi", () => {
  it("yalnız demo + 2FA kapalı + şifre tanımlıyken gösterilir", () => {
    Object.assign(process.env, { DEMO_ENVIRONMENT: "1", AUTH_2FA_OFF: "1", DEMO_PASSWORD: "x-1" });
    expect(demoLogins()?.accounts).toHaveLength(3);
    expect(demoLogins()?.password).toBe("x-1");
  });
  it("gerçek ortamda, 2FA açıkken veya şifre yokken gösterilmez", () => {
    Object.assign(process.env, { DEMO_ENVIRONMENT: "0", AUTH_2FA_OFF: "1", DEMO_PASSWORD: "x" });
    expect(demoLogins()).toBeNull();
    Object.assign(process.env, { DEMO_ENVIRONMENT: "1", AUTH_2FA_OFF: "0" });
    expect(demoLogins()).toBeNull();
    process.env.AUTH_2FA_OFF = "1";
    delete process.env.DEMO_PASSWORD;
    expect(demoLogins()).toBeNull();
  });
});
