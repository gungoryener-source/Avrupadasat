import { afterAll, describe, expect, it } from "vitest";
import { catalogFeed } from "./catalog-feed";
import { db } from "./db";

const run = `feed${Date.now()}`;

describe.skipIf(!process.env.DATABASE_URL)("katalog feed'i kiracı izolasyonu", () => {
  const ids: string[] = [];
  afterAll(async () => {
    await db().productContent.deleteMany({ where: { tenantId: { in: ids } } });
    await db().tenant.deleteMany({ where: { id: { in: ids } } });
  });

  it("yalnız kendi firmasının onaylı ürünleri", async () => {
    for (const n of ["a", "b"]) {
      const t = await db().tenant.create({ data: { name: `${run}-${n}`, slug: `${run}-${n}` } });
      ids.push(t.id);
      await db().stockItem.create({
        data: {
          tenantId: t.id,
          sku: `${n.toUpperCase()}-1`,
          name: "Ürün",
          ean: "4006381333931",
          priceCents: 1000,
          quantity: 5,
          contentApprovedAt: new Date(),
        },
      });
      await db().productContent.create({
        data: {
          tenantId: t.id,
          sku: `${n.toUpperCase()}-1`,
          titleTr: "Ürün",
          featuresTr: "-",
          titleDe: `Produkt ${n}`,
          descriptionDe: "Beschreibung",
          status: "APPROVED",
        },
      });
    }
    const f = await catalogFeed(ids[0]!, { brand: "X", linkTemplate: "https://s.de/{sku}" });
    expect(f.items.map((i) => i.id)).toEqual(["A-1"]);
    expect(f.items[0]!.title).toBe("Produkt a");
  });
});
