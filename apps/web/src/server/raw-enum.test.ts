import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Ham enum değeri (ör. PAZARA_GIRIS) ekrana basılmasın: JSX'te doğrudan {x.packageCode} vb. yasak */
const RAW = /(?<![=\w])\{\s*[\w.?]+\.(packageCode|companyForm|stage)\s*\}/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

describe("etiketler", () => {
  it("paket, şirket türü ve sevkiyat aşaması kodları etiketsiz gösterilmez", () => {
    const root = path.join(__dirname, "..");
    const hits = [...files(path.join(root, "app")), ...files(path.join(root, "components"))]
      .flatMap((f) =>
        readFileSync(f, "utf8")
          .split("\n")
          .map((l, i) => ({ f: path.relative(root, f), i: i + 1, l }))
          .filter(({ l }) => RAW.test(l)),
      )
      .map(({ f, i, l }) => `${f}:${i} ${l.trim()}`);
    expect(hits).toEqual([]);
  });
});
