import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { encryptField } from "@avrupadasat/db/crypto";
import { db } from "./db";
import { processReturn } from "./orders";
import {
  createReturnRequest,
  lookupOrderForReturn,
  receiveReturnRequest,
  returnReport,
  returnToken,
  verifyReturnToken,
} from "./returns";

const run = `ret${Date.now()}`;
let A: string, B: string, orderA: string, orderB: string;
const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";
const PNG = Buffer.from(
  "89504e470d0a1a0a0000000d4948445200000001000000010806000000" +
    "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082",
  "hex",
);
const ship = (zip: string) =>
  encryptField(
    JSON.stringify({ name: "Max", street: "Str. 1", zip, city: "Berlin", country: "DE" }),
  );

describe.skipIf(!process.env.DATABASE_URL)("alıcı iade portalı ve rapor", () => {
  beforeAll(async () => {
    A = (await db().tenant.create({ data: { name: "A", slug: `${run}-a` } })).id;
    B = (await db().tenant.create({ data: { name: "B", slug: `${run}-b` } })).id;
    await db().stockItem.createMany({
      data: [
        { tenantId: A, sku: "SKU-1", name: "Havlu", quantity: 0 },
        { tenantId: A, sku: "SKU-2", name: "Bornoz", quantity: 0 },
        { tenantId: B, sku: "SKU-1", name: "Başka", quantity: 0 },
      ],
    });
    const ext = `${run}-777`;
    // Aynı sipariş no iki firmada: posta kodu ayırır
    orderA = (
      await db().order.create({
        data: {
          tenantId: A,
          channel: "AMAZON",
          externalId: ext,
          status: "SHIPPED",
          shippedAt: new Date(),
          shipToEnc: ship("10115"),
          orderedAt: new Date(),
          lines: {
            create: [
              { tenantId: A, sku: "SKU-1", quantity: 2 },
              { tenantId: A, sku: "SKU-2", quantity: 1 },
            ],
          },
        },
      })
    ).id;
    orderB = (
      await db().order.create({
        data: {
          tenantId: B,
          channel: "AMAZON",
          externalId: ext,
          status: "ALLOCATED",
          shipToEnc: ship("80331"),
          orderedAt: new Date(),
          lines: { create: [{ tenantId: B, sku: "SKU-1", quantity: 1 }] },
        },
      })
    ).id;
  });
  afterAll(async () => {
    const ids = { in: [A, B] };
    await db().stockLot.deleteMany({ where: { tenantId: ids } });
    await db().stockMovement.deleteMany({ where: { tenantId: ids } });
    await db().auditLog.deleteMany({ where: { tenantId: ids } });
    await db().tenant.deleteMany({ where: { id: ids } });
  });

  it("sipariş no + posta kodu; yanlış kodda var/yok belli edilmez; gönderilmemiş ve süre", async () => {
    const ok = await lookupOrderForReturn(`${run}-777`, "10 115");
    expect(ok.ok).toBe(true);
    expect(verifyReturnToken((ok as { token: string }).token)).toBe(orderA);
    expect(await lookupOrderForReturn(`${run}-777`, "99999")).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await lookupOrderForReturn(`${run}-yok`, "10115")).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await lookupOrderForReturn(`${run}-777`, "80331")).toEqual({
      ok: false,
      error: "not_shipped",
    });
    const later = new Date(Date.now() + 40 * 86_400_000);
    expect(await lookupOrderForReturn(`${run}-777`, "10115", later)).toEqual({
      ok: false,
      error: "window_closed",
    });
  });

  it("anahtar: sahte imza ve süresi geçmiş anahtar reddedilir", () => {
    const t = returnToken(orderA);
    expect(verifyReturnToken(t.replace(orderA, orderB))).toBeNull();
    expect(verifyReturnToken(t.slice(0, -2) + "xx")).toBeNull();
    expect(verifyReturnToken(returnToken(orderA, Date.now() - 2 * 3600_000))).toBeNull();
  });

  it("talep: adet sınırı, neden zorunlu, virüslü dosya reddi; talep oluşur, ikinci kez aynı adet açılmaz", async () => {
    const token = returnToken(orderA);
    expect(
      await createReturnRequest(token, {
        items: [{ sku: "SKU-1", quantity: 3, reason: "SIZE" }],
        photos: [],
      }),
    ).toMatchObject({ ok: false, error: expect.stringMatching(/höchstens 2/) });
    expect(
      await createReturnRequest(token, {
        items: [{ sku: "SKU-1", quantity: 1, reason: "" }],
        photos: [],
      }),
    ).toMatchObject({ ok: false, error: expect.stringMatching(/Rückgabegrund/) });
    expect(
      await createReturnRequest(token, {
        items: [{ sku: "SKU-1", quantity: 1, reason: "DEFECTIVE" }],
        photos: [{ name: "x.png", data: Buffer.concat([PNG, Buffer.from(EICAR)]) }],
      }),
    ).toMatchObject({ ok: false, error: expect.stringMatching(/abgelehnt/) });
    expect(
      await createReturnRequest(token, {
        items: [{ sku: "SKU-1", quantity: 1, reason: "DEFECTIVE" }],
        photos: [{ name: "x.pdf", data: Buffer.from("%PDF-1.4 x") }],
      }),
    ).toMatchObject({ ok: false, error: expect.stringMatching(/JPG, PNG/) });
    const r = await createReturnRequest(token, {
      items: [
        { sku: "SKU-1", quantity: 2, reason: "DEFECTIVE" },
        { sku: "SKU-2", quantity: 0, reason: "" },
      ],
      email: "max@example.de",
      comment: "Naht offen",
      photos: [{ name: "a.png", data: PNG }],
    });
    expect(r).toMatchObject({ ok: true, rmaCode: expect.stringMatching(/^R-/) });
    const req = await db().returnRequest.findFirstOrThrow({
      where: { orderId: orderA },
      include: { items: true, photos: true },
    });
    expect(req.tenantId).toBe(A);
    expect(req.emailEnc).not.toContain("max@");
    expect(req.items).toMatchObject([
      { sku: "SKU-1", quantity: 2, status: "REQUESTED", reasonCode: "DEFECTIVE" },
    ]);
    expect(req.photos).toHaveLength(1);
    expect(
      await createReturnRequest(token, {
        items: [{ sku: "SKU-1", quantity: 1, reason: "SIZE" }],
        photos: [],
      }),
    ).toMatchObject({ ok: false, error: expect.stringMatching(/höchstens 0/) });
  });

  it("depo: teslim almadan işlenmez; teslim alınca işlenir ve stoğa döner; başka firma göremez", async () => {
    const req = await db().returnRequest.findFirstOrThrow({
      where: { orderId: orderA },
      include: { items: true },
    });
    const item = req.items[0]!;
    expect(await processReturn(A, item.id, "SELLABLE", "u")).toMatchObject({ ok: false });
    expect(await receiveReturnRequest(B, req.id, "u")).toMatchObject({ ok: false });
    expect(await receiveReturnRequest(A, req.id, "u")).toMatchObject({ ok: true });
    expect(await receiveReturnRequest(A, req.id, "u")).toMatchObject({ ok: false });
    expect((await processReturn(A, item.id, "SELLABLE", "u")).ok).toBe(true);
    const s = await db().stockItem.findUniqueOrThrow({
      where: { tenantId_sku: { tenantId: A, sku: "SKU-1" } },
    });
    expect(s.quantity).toBe(2);
  });

  it("rapor: ürün başına oran ve neden; diğer firmanın verisi karışmaz", async () => {
    const r = await returnReport(A, 90);
    const row = r.rows.find((x) => x.sku === "SKU-1")!;
    expect(row).toMatchObject({ shipped: 2, returned: 2, rate: 100, sellerFault: 2 });
    expect(row.reasons).toEqual({ DEFECTIVE: 2 });
    expect(r.rows.find((x) => x.sku === "SKU-2")).toMatchObject({
      shipped: 1,
      returned: 0,
      rate: 0,
    });
    expect((await returnReport(B, 90)).returned).toBe(0);
  });
});
