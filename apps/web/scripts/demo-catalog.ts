/**
 * Demo dropship kataloğu (D1): kurgusal tedarikçi, onaylı ürünler ve düz renkli yer tutucu görseller.
 * Yalnız demo-data.ts üzerinden, demo veritabanında çalışır. Tekrar çalıştırılabilir.
 */
import { crc32, deflateSync } from "node:zlib";
import { encryptField } from "@avrupadasat/db/crypto";
import { addCatalogImage, reviewProduct, saveProduct, submitProduct } from "../src/server/catalog";
import { addToStore } from "../src/server/catalog-seller";
import { db } from "../src/server/db";
import { DEMO_ACCOUNTS } from "../src/server/demo-accounts";
import { hashPassword } from "../src/server/password";
import { syncStockDe, ensureVendorWarehouse } from "../src/server/vendor-warehouse";
import { setVendorStatus } from "../src/server/vendors";

/** Tek renkli PNG (yer tutucu ürün görseli) */
export function solidPng(w: number, h: number, [r, g, b]: [number, number, number]): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit derinliği
  ihdr[9] = 2; // RGB
  const row = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x++) row.set([r, g, b], 1 + x * 3);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const GPSR = "Demo Halı Atölyesi Ltd. Şti., Uşak, Türkiye, info@demo.invalid";

const PRODUCTS = [
  {
    title: "El dokuma kilim 120x180",
    descriptionTr:
      "Yün, el dokuması, doğal boya kilim. 120x180 cm. Her parça hafif farklılık gösterebilir.",
    category: "tekstil",
    color: [176, 74, 52] as [number, number, number],
    variants: [
      {
        vendorSku: "DH-KLM-120",
        optionLabel: "Kırmızı",
        wholesaleCents: 4900,
        rrpCents: 14_900,
        stock: 18,
        weightGrams: 2400,
      },
      {
        vendorSku: "DH-KLM-120-L",
        optionLabel: "Lacivert",
        wholesaleCents: 4900,
        rrpCents: 14_900,
        stock: 9,
        weightGrams: 2400,
      },
    ],
    shipFromDe: true,
  },
  {
    title: "Pamuklu peştemal",
    descriptionTr: "Yüzde yüz pamuk, 90x180 cm hafif peştemal; plaj, hamam ve banyo için.",
    category: "tekstil",
    color: [64, 128, 160] as [number, number, number],
    variants: [
      {
        vendorSku: "DH-PST-01",
        optionLabel: "Mavi çizgili",
        wholesaleCents: 650,
        rrpCents: 2490,
        stock: 140,
        weightGrams: 350,
      },
    ],
    shipFromDe: false,
  },
  {
    title: "Bakır cezve 300 ml",
    descriptionTr: "Elde dövme bakır cezve, kalaylı iç yüzey, ahşap sap. 300 ml, 2-3 fincan.",
    category: "ev-mutfak",
    color: [184, 115, 51] as [number, number, number],
    variants: [
      {
        vendorSku: "DH-CZV-300",
        optionLabel: null,
        wholesaleCents: 900,
        rrpCents: 2990,
        stock: 60,
        weightGrams: 420,
      },
    ],
    shipFromDe: false,
  },
];

export async function seedCatalogDemo(cred: { password: string; secret: string }) {
  const email = DEMO_ACCOUNTS.vendor;
  if (await db().user.findUnique({ where: { email } })) return;
  const admin = await db().user.findUnique({ where: { email: DEMO_ACCOUNTS.admin } });
  if (!admin) return;
  const u = await db().user.create({
    data: {
      email,
      name: "Murat Aydın",
      // Giriş bilgileri firma sahibi demo hesabıyla aynı (şifre ve TOTP)
      passwordHash: await hashPassword(cred.password),
      twoFactorSecretEnc: encryptField(cred.secret),
      twoFactorEnabledAt: new Date(),
    },
  });
  const v = await db().vendor.create({
    data: {
      name: "Demo Halı Atölyesi",
      legalName: "Demo Halı Atölyesi Ltd. Şti.",
      email,
      phone: "+90 276 000 00 00",
      city: "Uşak",
      description: "Kurgusal demo tedarikçi: el dokuma kilim, peştemal ve bakır ürünler.",
      termsAcceptedAt: new Date(),
      members: { create: { userId: u.id, role: "OWNER" } },
    },
  });
  await setVendorStatus(v.id, "APPROVED", null, admin.id);
  const actor = { kind: "vendor" as const, vendorId: v.id, userId: u.id };
  for (const p of PRODUCTS) {
    const r = await saveProduct(actor, v.id, null, {
      title: p.title,
      descriptionTr: p.descriptionTr,
      category: p.category,
      gpsrManufacturer: GPSR,
      shipFromTr: true,
      shipFromDe: p.shipFromDe,
      handlingDays: 2,
      variants: p.variants.map((x) => ({ ...x, optionLabel: x.optionLabel ?? undefined })),
    });
    if (!r.ok) throw new Error(`Demo katalog: ${r.error}`);
    await addCatalogImage(actor, r.id, solidPng(480, 480, p.color));
    await submitProduct(actor, r.id);
    await reviewProduct(r.id, "APPROVE", null, admin.id);
  }
  // Demo mağaza (/shop): Almanca içerik ve AB sorumlu kişi tamam olan iki ürün mağazada
  const DE: Record<string, [string, string, string]> = {
    "El dokuma kilim 120x180": [
      "Handgewebter Kelim 120 x 180 cm (Demo)",
      "Handgewebter Kelim aus Wolle mit Naturfarben, 120 x 180 cm. Jedes Stück ist ein Unikat; leichte Abweichungen sind möglich.",
      "Handgewebt aus Wolle\nNaturfarben\n120 x 180 cm",
    ],
    "Pamuklu peştemal": [
      "Hamamtuch aus Baumwolle (Demo)",
      "Leichtes Hamamtuch aus 100 % Baumwolle, 90 x 180 cm – für Strand, Sauna und Bad.",
      "100 % Baumwolle\n90 x 180 cm\nSchnell trocknend",
    ],
  };
  for (const [title, [titleDe, descriptionDe, bulletsDe]] of Object.entries(DE))
    await db().catalogProduct.updateMany({
      where: { vendorId: v.id, title },
      data: {
        titleDe,
        descriptionDe,
        bulletsDe,
        gpsrResponsible: "Demo Import GmbH, Musterstraße 1, 10115 Berlin",
        shopEnabled: true,
      },
    });
  // Almanya deposu: kilimden 8 adet depoda (demo; mal kabul akışı yerine doğrudan sayım)
  const wh = await ensureVendorWarehouse(v.id, admin.id);
  await db().stockItem.updateMany({
    where: { tenantId: wh, sku: { in: ["DH-KLM-120", "DH-KLM-120-L"] } },
    data: { quantity: 8 },
  });
  await syncStockDe(v.id);
  // Demo satıcı (Yıldız Tekstil) peştemali mağazasına eklemiş olsun
  const t = await db().tenant.findUnique({ where: { slug: "yildiz-tekstil" } });
  const pst = await db().catalogVariant.findFirst({ where: { vendorSku: "DH-PST-01" } });
  if (t && pst)
    await addToStore(t.id, admin.id, [pst.id], {
      markupPct: 80,
      markupFixedCents: 0,
      round99: true,
    });
  console.info(`Demo katalog: ${PRODUCTS.length} onaylı ürün (${email})`);
}
