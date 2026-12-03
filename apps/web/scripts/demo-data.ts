import { randomBytes } from "node:crypto";
/**
 * Demo verisi — uygulamanın gerçek iş fonksiyonlarıyla üretilir. YALNIZ ayrı bir demo veritabanında çalıştırın.
 *   DATABASE_URL=postgresql://…/avrupadasat_demo npx tsx scripts/demo-data.ts
 * Canlıya çıkmaz (NODE_ENV=production'da çalışmaz). Kişiler ve firmalar kurgusaldır.
 */
import type { Prisma } from "@avrupadasat/db";
import { encryptField } from "@avrupadasat/db/crypto";
import { currentPeriod } from "./demo-period";
import { draftInvoice, encryptLegacyInvoices, issueInvoice } from "../src/server/billing";
import { db } from "../src/server/db";
import { saveEuParty } from "../src/server/eu-party";
import { createQuote } from "../src/server/quotes";
import { createSupplier, setProductFulfillment } from "../src/server/dropship";
import { contentOf, ensureDraft, saveReport, sendReport } from "../src/server/eligibility";
import { assignLead, setLeadStatus, submitLead } from "../src/server/leads";
import {
  connectChannel,
  processReturn,
  registerReturn,
  shipOrder,
  syncOrders,
} from "../src/server/orders";
import { DEMO_ACCOUNTS } from "../src/server/demo-accounts";
import { seedCatalogDemo } from "./demo-catalog";
import { syncSystemTasks } from "../src/server/system-tasks";
import { hashPassword } from "../src/server/password";
import { advanceStage, createAsn, importCatalog, receiveShipment } from "../src/server/shipments";

// Yalnız demo veritabanı: adı avrupadasat_demo olan ya da açıkça demo ortamı olarak işaretlenmiş
// (DEMO_ENVIRONMENT=1, ör. Vercel demo projesi). Gerçek müşteri veritabanında asla çalışmaz.
const demoEnv = process.env.DEMO_ENVIRONMENT === "1";
if (process.env.NODE_ENV === "production" && !demoEnv)
  throw new Error("Demo verisi üretimde çalıştırılamaz");
if (!demoEnv && !/avrupadasat_demo/.test(process.env.DATABASE_URL ?? ""))
  throw new Error("Yalnız avrupadasat_demo veritabanında çalışır");

/** Rastgele base32 TOTP anahtarı (20 bayt) */
function randomTotpSecret() {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  return Array.from(randomBytes(32), (b) => alphabet[b % 32]).join("");
}

// Giriş bilgileri depoya yazılmaz: .env'den okunur ya da her çalıştırmada üretilip ekrana basılır.
export const DEMO = {
  password: process.env.DEMO_PASSWORD ?? `Demo-${randomBytes(6).toString("hex")}!`,
  adminSecret: process.env.DEMO_ADMIN_TOTP ?? randomTotpSecret(),
  ownerSecret: process.env.DEMO_OWNER_TOTP ?? randomTotpSecret(),
  admin: DEMO_ACCOUNTS.admin,
  owner: DEMO_ACCOUNTS.owner,
};

/** GTIN-13 kontrol hanesi */
function gtin13(base12: string) {
  const sum = base12
    .split("")
    .map(Number)
    .reduce((s, d, i) => s + d * (i % 2 === 0 ? 1 : 3), 0);
  return base12 + ((10 - (sum % 10)) % 10);
}

async function user(email: string, name: string, staffRole: "ADMIN" | null, secret: string) {
  return db().user.create({
    data: {
      email,
      name,
      staffRole,
      passwordHash: await hashPassword(DEMO.password),
      twoFactorSecretEnc: encryptField(secret),
      twoFactorEnabledAt: new Date(),
    },
  });
}

/**
 * Demo giriş bilgilerini ortamdaki değerlere eşitler (DEMO_RESET_CREDENTIALS=1).
 * Yalnız iki demo hesabına dokunur; açık oturumları kapatır, kilidi kaldırır. Değerler günlüğe yazılmaz.
 */
async function resetCredentials() {
  if (!process.env.DEMO_PASSWORD || !process.env.DEMO_ADMIN_TOTP || !process.env.DEMO_OWNER_TOTP)
    throw new Error("Sıfırlama için DEMO_PASSWORD, DEMO_ADMIN_TOTP ve DEMO_OWNER_TOTP gerekli");
  const passwordHash = await hashPassword(DEMO.password);
  for (const [email, secret] of [
    [DEMO.admin, DEMO.adminSecret],
    [DEMO.owner, DEMO.ownerSecret],
    [DEMO_ACCOUNTS.vendor, DEMO.ownerSecret],
  ] as const) {
    const u = await db().user.findUnique({ where: { email } });
    if (!u) continue;
    await db().$transaction([
      db().user.update({
        where: { id: u.id },
        data: {
          passwordHash,
          twoFactorSecretEnc: encryptField(secret),
          twoFactorEnabledAt: new Date(),
          failedLogins: 0,
          lockedUntil: null,
        },
      }),
      db().session.deleteMany({ where: { userId: u.id } }),
    ]);
  }
  console.info("Demo giriş bilgileri ortam değerlerine eşitlendi");
}

/**
 * Demo verisi sürüm yükseltmesi (Faz 2): kayıt adımları "Tamam" olan demo firmaların resmî
 * değerlerini doldurur, şirket türü ve yetkilileri ekler, sistem görevlerini oluşturur.
 * Yalnız BOŞ alanlara yazar; tekrar çalışması zararsızdır. Değerler açıkça kurgusaldır
 * (gerçek bir firmaya ait numara değildir).
 */
const DEMO_COMPANY: Record<
  string,
  {
    legalName: string;
    companyForm: "UG" | "GMBH";
    businessAddress?: string;
    representatives?: { name: string; role: string }[];
    steps: Partial<{
      TICARET_SICILI: { registerNumber: string; registerCourt: string; registeredAt: string };
      VERGI_NO: string;
      UST_ID: string;
      EORI: string;
      LUCID: string;
    }>;
  }
> = {
  "yildiz-tekstil": {
    legalName: "Yıldız Tekstil GmbH (Demo)",
    companyForm: "GMBH",
    businessAddress: "Musterstraße 1, 10115 Berlin (Demo-Adresse)",
    representatives: [{ name: "Zeynep Demir", role: "Geschäftsführerin" }],
    steps: {
      TICARET_SICILI: {
        registerNumber: "HRB 000001",
        registerCourt: "Amtsgericht Charlottenburg (Demo)",
        registeredAt: "2026-10-15",
      },
      VERGI_NO: "00/000/00001",
      UST_ID: "DE000000001",
      EORI: "DE0000000000001",
      LUCID: "DE0000000000001",
    },
  },
  "koza-ipek": {
    legalName: "Koza İpek UG (haftungsbeschränkt) (Demo)",
    companyForm: "UG",
    representatives: [{ name: "Demo Yetkili", role: "Geschäftsführer" }],
    steps: {
      TICARET_SICILI: {
        registerNumber: "HRB 000002",
        registerCourt: "Amtsgericht Charlottenburg (Demo)",
        registeredAt: "2026-11-10",
      },
    },
  },
  "ege-kozmetik": { legalName: "Ege Kozmetik GmbH i.G. (Demo)", companyForm: "GMBH", steps: {} },
};

async function upgradeDemo() {
  await seedCatalogDemo({ password: DEMO.password, secret: DEMO.ownerSecret });
  for (const [slug, d] of Object.entries(DEMO_COMPANY)) {
    const t = await db().tenant.findUnique({
      where: { slug },
      include: { registration: { select: { step: true, status: true } } },
    });
    if (!t) continue;
    const done = new Set(t.registration.filter((r) => r.status === "TAMAM").map((r) => r.step));
    const data: Prisma.TenantUpdateInput = {};
    if (!t.legalName) data.legalName = d.legalName;
    if (!t.companyForm) data.companyForm = d.companyForm;
    if (!t.businessAddress && d.businessAddress) data.businessAddress = d.businessAddress;
    const reps = Array.isArray(t.representatives) ? t.representatives : [];
    if (reps.length === 0 && d.representatives) data.representatives = d.representatives;
    const st = d.steps;
    if (done.has("TICARET_SICILI") && st.TICARET_SICILI) {
      if (!t.registerNumber) data.registerNumber = st.TICARET_SICILI.registerNumber;
      if (!t.registerCourt) data.registerCourt = st.TICARET_SICILI.registerCourt;
      if (!t.registeredAt)
        data.registeredAt = new Date(`${st.TICARET_SICILI.registeredAt}T00:00:00Z`);
    }
    if (done.has("VERGI_NO") && st.VERGI_NO && !t.taxNumberEnc)
      data.taxNumberEnc = encryptField(st.VERGI_NO);
    if (done.has("UST_ID") && st.UST_ID && !t.vatId) data.vatId = st.UST_ID;
    if (done.has("EORI") && st.EORI && !t.eoriNumber) data.eoriNumber = st.EORI;
    if (done.has("LUCID") && st.LUCID && !t.lucidNumber) data.lucidNumber = st.LUCID;
    if (Object.keys(data).length) {
      await db().tenant.update({ where: { id: t.id }, data });
      console.info(`Demo yükseltme: ${slug} → ${Object.keys(data).join(", ")}`);
    }
    await syncSystemTasks(t.id);
  }
  await upgradeDemoFaz4();
  // Faz 5a: eski düz tutarlı faturaları şifrele
  const enc = await encryptLegacyInvoices();
  if (enc) console.log(`Demo yükseltme (Faz 5): ${enc} fatura şifrelendi`);
}

/**
 * Faz 3–4 demo yükseltmesi (yalnız boş alanlar; tekrar çalışması zararsız):
 * - Aktif demo firmada (Yıldız Tekstil GmbH) yeni kuruluş adımları tamamlanmış görünür
 * - Ürün kartları (GTİP, menşe, ağırlık, fiyat, GPSR) ve raf atamaları
 * Değerler kurgusaldır.
 */
async function upgradeDemoFaz4() {
  const t = await db().tenant.findUnique({ where: { slug: "yildiz-tekstil" } });
  if (!t) return;
  for (const step of ["GEWERBE", "TRANSPARENZ", "BANKA", "GPSR_SORUMLU"] as const)
    await db().registrationTask.upsert({
      where: { tenantId_step: { tenantId: t.id, step } },
      create: { tenantId: t.id, step, status: "TAMAM", note: "Tamamlandı" },
      update: {},
    });
  if (!t.ibanEnc)
    // Kurgusal, kontrol hanesi geçerli örnek IBAN (ISO 13616 örneği)
    await db().tenant.update({
      where: { id: t.id },
      data: { ibanEnc: encryptField("DE89370400440532013000"), vatFrequency: "MONTHLY" },
    });
  const items = await db().stockItem.findMany({
    // Katalog bağlantılı (dropship) kartlar tedarikçiden beslenir
    where: { tenantId: t.id, catalogVariantId: null, fulfillmentMode: "WAREHOUSE" },
    orderBy: { sku: "asc" },
  });
  let n = 0;
  for (const [i, it] of items.entries()) {
    const data: Prisma.StockItemUpdateInput = {};
    if (!it.location)
      data.location = `A-${String(Math.floor(i / 4) + 1).padStart(2, "0")}-${String((i % 4) + 1).padStart(2, "0")}`;
    if (!it.hsCode) {
      const towel = it.sku.startsWith("HV");
      data.hsCode = towel ? "63026000" : it.sku.startsWith("BRN") ? "63022100" : "63049200";
      data.originCountry = "TR";
      data.category = "tekstil";
      data.netWeightG = towel ? 450 : 1200;
      data.grossWeightG = towel ? 500 : 1350;
      data.costCents = towel ? 520 : 1450;
      data.priceCents = towel ? 1990 : 4990;
      data.gpsrManufacturer = "Yıldız Tekstil San. Tic. A.Ş. (Demo), Denizli, Türkiye";
      data.gpsrResponsible = "Yıldız Tekstil GmbH (Demo), Musterstraße 1, 10115 Berlin";
      data.gpsrWarnings = "İlk kullanımdan önce ayrı yıkayın.";
    }
    if (Object.keys(data).length) {
      await db().stockItem.update({ where: { id: it.id }, data });
      n++;
    }
  }
  if (n) console.info(`Demo yükseltme (Faz 4): ${n} ürün kartı / raf`);
}

async function main() {
  if (process.env.DEMO_RESET_CREDENTIALS === "1") await resetCredentials();
  if (await db().tenant.findUnique({ where: { slug: "yildiz-tekstil" } })) {
    console.info("Demo verisi zaten yüklü; yalnız sürüm yükseltmesi");
    await upgradeDemo();
    return;
  }
  const admin = await user(DEMO.admin, "Elif Kaya", "ADMIN", DEMO.adminSecret);
  const T = (
    await db().tenant.create({
      data: {
        name: "Yıldız Tekstil",
        slug: "yildiz-tekstil",
        city: "Denizli",
        status: "ACTIVE",
        packageCode: "PAZARA_GIRIS",
      },
    })
  ).id;
  const owner = await user(DEMO.owner, "Zeynep Demir", null, DEMO.ownerSecret);
  await db().membership.create({ data: { userId: owner.id, tenantId: T, role: "CLIENT_OWNER" } });
  await db().registrationTask.createMany({
    data: (
      [
        "VEKALETNAME",
        "APOSTIL",
        "NOTER",
        "TICARET_SICILI",
        "VERGI_NO",
        "UST_ID",
        "EORI",
        "LUCID",
      ] as const
    ).map((step) => ({ tenantId: T, step, status: "TAMAM" as const, note: "Tamamlandı" })),
  });
  await saveEuParty(
    T,
    {
      importerModel: "OWN_DE_COMPANY",
      responsibleName: "Yıldız Tekstil GmbH",
      responsibleAddress: "Hafenstraße 12, 47119 Duisburg",
      responsibleEmail: "produkt@yildiztekstil.demo",
      lucidNumber: "DE4029381726354",
    },
    owner.id,
  );

  const products = [
    ["HV-50-BYZ", "Pamuklu havlu 50x90 beyaz", "869123400001"],
    ["HV-50-GRI", "Pamuklu havlu 50x90 gri", "869123400002"],
    ["HV-70-BYZ", "Banyo havlusu 70x140 beyaz", "869123400003"],
    ["BRN-L-BYZ", "Bornoz L beyaz", "869123400004"],
    ["BRN-M-LAC", "Bornoz M lacivert", "869123400005"],
    ["PST-ST-3", "Peştemal seti (3'lü)", "869123400006"],
  ];
  await importCatalog(
    T,
    "sku;ad;ean\n" + products.map(([s, n, e]) => `${s};${n};${gtin13(e!)}`).join("\n"),
    owner.id,
  );

  // Sevkiyat 1: depoya kabul edildi (bir kolide hasar)
  const s1 = await createAsn(
    T,
    {
      reference: "YT-2026-011",
      origin: "Denizli",
      carrier: "Ekol",
      pallets: 8,
      cartons: 96,
      lines: [
        { sku: "HV-50-BYZ", quantity: 600 },
        { sku: "HV-50-GRI", quantity: 400 },
        { sku: "HV-70-BYZ", quantity: 300 },
        { sku: "BRN-L-BYZ", quantity: 120 },
        { sku: "BRN-M-LAC", quantity: 120 },
        { sku: "PST-ST-3", quantity: 200 },
      ],
    },
    owner.id,
  );
  for (const st of ["TR_CIKIS", "AB_GIRIS", "GUMRUK"] as const)
    await advanceStage(T, s1.id, st, null, admin.id);
  await receiveShipment(
    T,
    s1.id,
    [
      { sku: "HV-50-BYZ", receivedQty: 600, damagedQty: 0 },
      { sku: "HV-50-GRI", receivedQty: 398, damagedQty: 2 },
      { sku: "HV-70-BYZ", receivedQty: 300, damagedQty: 0 },
      { sku: "BRN-L-BYZ", receivedQty: 120, damagedQty: 0 },
      { sku: "BRN-M-LAC", receivedQty: 120, damagedQty: 0 },
      { sku: "PST-ST-3", receivedQty: 200, damagedQty: 0 },
    ],
    admin.id,
  );
  // Sevkiyat 2: yolda (AB girişi)
  const s2 = await createAsn(
    T,
    {
      reference: "YT-2026-012",
      origin: "Denizli",
      carrier: "Ekol",
      expectedAt: new Date(Date.now() + 5 * 86_400_000),
      pallets: 6,
      cartons: 72,
      lines: [
        { sku: "HV-50-BYZ", quantity: 500 },
        { sku: "BRN-L-BYZ", quantity: 150 },
      ],
    },
    owner.id,
  );
  for (const st of ["TR_CIKIS", "AB_GIRIS"] as const)
    await advanceStage(T, s2.id, st, null, admin.id);

  // Satış kanalları (demo modu) ve siparişler
  for (const ch of ["AMAZON", "EBAY", "WEBSHOP"] as const) {
    await connectChannel(T, ch, owner.id);
    await syncOrders(T, ch);
  }
  const orders = await db().order.findMany({
    where: { tenantId: T, status: { in: ["NEW", "ALLOCATED"] } },
    orderBy: { orderedAt: "asc" },
  });
  let n = 0;
  for (const o of orders.slice(0, Math.ceil(orders.length * 0.6))) {
    n++;
    await shipOrder(T, o.id, "DHL", `0034043416${String(1000000000 + n).slice(-10)}`, admin.id);
  }
  const shipped = await db().order.findFirst({
    where: { tenantId: T, status: "SHIPPED" },
    include: { lines: true },
  });
  if (shipped) {
    const r = await registerReturn(
      T,
      { orderId: shipped.id, sku: shipped.lines[0]!.sku, quantity: 1, reason: "Beden uymadı" },
      admin.id,
    );
    if (r.ok) await processReturn(T, r.id, "SELLABLE", admin.id);
  }
  // Fatura alıcı adresi demo firma profilinden gelir; kesimden önce doldurulmalı
  await upgradeDemo();
  await draftInvoice(T, currentPeriod(), admin.id);
  const inv = await db().invoice.findFirstOrThrow({ where: { tenantId: T } });
  await issueInvoice(inv.id, admin.id);

  // Diğer firmalar: kuruluş sürecinde
  for (const [name, slug, city, pending] of [
    ["Koza İpek", "koza-ipek", "Bursa", "VERGI_NO"],
    ["Ege Kozmetik", "ege-kozmetik", "İzmir", "NOTER"],
  ] as const) {
    const t = await db().tenant.create({
      data: { name, slug, city, status: "ONBOARDING", packageCode: "OPERASYON" },
    });
    const steps = [
      "VEKALETNAME",
      "APOSTIL",
      "NOTER",
      "TICARET_SICILI",
      "VERGI_NO",
      "UST_ID",
    ] as const;
    const idx = steps.indexOf(pending);
    await db().registrationTask.createMany({
      data: steps.map((step, i) => ({
        tenantId: t.id,
        step,
        status:
          i < idx ? ("TAMAM" as const) : i === idx ? ("SURUYOR" as const) : ("BEKLIYOR" as const),
      })),
    });
  }

  // CRM: uygunluk raporu talepleri ve bir teklif
  const leads = [
    ["Anadolu Seramik A.Ş.", "info@anadoluseramik.demo", "ev-mutfak", "213.0.113.21"],
    ["Ege Zeytinyağı Ltd.", "dis.ticaret@egezeytin.demo", "gida", "213.0.113.22"],
    ["İnegöl Mobilya San.", "export@inegolmobilya.demo", "mobilya", "213.0.113.23"],
  ] as const;
  const ids: string[] = [];
  for (const [companyName, email, category, ip] of leads) {
    const r = await submitLead(
      {
        companyName,
        email,
        phone: "+90 532 000 00 00",
        category,
        consentKvkk: true,
        attribution: { utmSource: "google", utmCampaign: "almanya-depo" },
      },
      ip,
    );
    if (r.ok) ids.push(r.leadId);
  }
  for (const id of ids) await assignLead(id, admin.id, admin.id);
  if (ids[0]) {
    await setLeadStatus(ids[0], { status: "CONTACTED" }, admin.id);
    // Uygunluk raporu: taslak → özet → gönderim (talep "Rapor gönderildi" olur)
    const draft = await ensureDraft(ids[0], admin.id);
    await saveReport(
      draft.id,
      { ...contentOf(draft), summary: "Demo: örnek rapor özeti. Gerçek müşteri verisi değildir." },
      admin.id,
    );
    await sendReport(draft.id, admin.id);
  }
  if (ids[1])
    await setLeadStatus(
      ids[1],
      { status: "LOST", lostReason: "NOT_READY", lostNote: "Demo: 2027'de tekrar görüşülecek" },
      admin.id,
    );
  if (ids[2]) {
    await setLeadStatus(ids[2], { status: "REPORT_SENT" }, admin.id);
    await createQuote({
      leadId: ids[2],
      packageCode: "PAZARA_GIRIS",
      companyForm: "GMBH",
      actorUserId: admin.id,
    });
  }
  // Dropshipping örneği: tedarikçi ve tedarikçiden gönderilen bir ürün (kurgusal)
  if (!(await db().supplier.findFirst({ where: { tenantId: T } }))) {
    const sup = await createSupplier(
      T,
      {
        name: "Demo Tedarikçi (Uşak)",
        email: "tedarikci@demo.invalid",
        country: "TR",
        leadTimeDays: 3,
      },
      admin.id,
    );
    if (sup.ok) {
      const item = await db().stockItem.create({
        data: {
          tenantId: T,
          sku: "DS-HALI-01",
          name: "El dokuma kilim (dropship, demo)",
          priceCents: 14_900,
        },
      });
      await setProductFulfillment(T, item.id, "DROPSHIP", sup.id, "UH-KLM-01", admin.id);
    }
  }
  await upgradeDemo();
  console.info(
    `Demo hazır: ${orders.length} sipariş (${n} kargolandı), 2 sevkiyat, ${ids.length} talep`,
  );
  // Bilgiler .env'den geldiyse günlüğe yazılmaz (ör. Vercel derleme günlüğü); yalnız rastgele üretildiyse gösterilir
  if (!process.env.DEMO_PASSWORD) {
    console.info(
      `Giriş: ${DEMO.admin} / ${DEMO.owner} · şifre ${DEMO.password} · TOTP yönetici ${DEMO.adminSecret}, sahip ${DEMO.ownerSecret}`,
    );
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db().$disconnect());
