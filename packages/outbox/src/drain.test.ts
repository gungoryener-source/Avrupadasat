import { describe, expect, it } from "vitest";
import { BACKOFF_MS, nextAttemptDelay } from "./drain";

describe("outbox yeniden deneme beklemesi", () => {
  it("artan bekleme: 1 dk → 5 dk → 30 dk → 2 sa, sonra sabit", () => {
    expect(nextAttemptDelay(1)).toBe(60_000);
    expect(nextAttemptDelay(2)).toBe(5 * 60_000);
    expect(nextAttemptDelay(3)).toBe(30 * 60_000);
    expect(nextAttemptDelay(4)).toBe(2 * 3600_000);
    expect(nextAttemptDelay(9)).toBe(BACKOFF_MS.at(-1));
    expect(nextAttemptDelay(0)).toBe(60_000);
  });
});
