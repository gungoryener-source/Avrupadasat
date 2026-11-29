import { describe, expect, it } from "vitest";
import { downloadable, scanBuffer, scanner, scanRequired, storedScanStatus } from "./files";

const E = (o: Record<string, string>) => o as unknown as NodeJS.ProcessEnv;

const PROD = E({ NODE_ENV: "production" });
const DEMO = E({ NODE_ENV: "production", DEMO_ENVIRONMENT: "1" });
const DEMO2 = E({ NODE_ENV: "production", NEXT_PUBLIC_DEMO_MODE: "true" });

describe("virüs taraması ve karantina", () => {
  it("üretimde tarama zorunlu; demoda ve geliştirmede değil; SCAN_REQUIRED ile zorlanır", () => {
    expect(scanRequired(PROD)).toBe(true);
    expect(scanRequired(DEMO)).toBe(false);
    expect(scanRequired(DEMO2)).toBe(false);
    expect(scanRequired(E({ NODE_ENV: "development" }))).toBe(false);
    expect(scanRequired({ ...DEMO, SCAN_REQUIRED: "1" })).toBe(true);
  });

  it("tarayıcı yokken üretimde dosya karantinaya girer ve indirilemez", () => {
    expect(storedScanStatus("skipped", PROD)).toBe("pending");
    expect(storedScanStatus("skipped", DEMO)).toBe("skipped");
    expect(storedScanStatus("error", DEMO)).toBe("pending");
    expect(downloadable("pending", DEMO)).toBe(false);
    expect(downloadable("infected", DEMO)).toBe(false);
    expect(downloadable("skipped", PROD)).toBe(false);
    expect(downloadable("skipped", DEMO)).toBe(true);
    expect(downloadable("clean", PROD)).toBe(true);
  });

  it("tarayıcı seçimi ve Cloudmersive yanıtı", async () => {
    expect(scanner(E({}))).toBe("none");
    expect(scanner(E({ CLOUDMERSIVE_API_KEY: "k" }))).toBe("cloudmersive");
    expect(
      scanner(
        E({
          CLAMAV_HOST: "h",
          CLOUDMERSIVE_API_KEY: "k",
          SCANNER: "cloudmersive",
        }),
      ),
    ).toBe("cloudmersive");
    const env = E({ CLOUDMERSIVE_API_KEY: "k" });
    let seen: Headers | null = null;
    const reply = (body: unknown, status = 200) =>
      (async (_u: string, init: RequestInit) => {
        seen = new Headers(init.headers);
        return Response.json(body, { status });
      }) as unknown as typeof fetch;
    expect(await scanBuffer(Buffer.from("%PDF-1.4"), env, reply({ CleanResult: true }))).toBe(
      "clean",
    );
    expect(seen!.get("Apikey")).toBe("k");
    expect(await scanBuffer(Buffer.from("x"), env, reply({ CleanResult: false }))).toBe("infected");
    expect(await scanBuffer(Buffer.from("x"), env, reply({}, 500))).toBe("error");
    expect(await scanBuffer(Buffer.from("x"), E({}))).toBe("skipped");
  });
});
