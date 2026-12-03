/**
 * Uçtan uca testler için sabit hesaplar (YALNIZ yerel/CI). Her çalıştırmada sıfırlanır.
 * Çıktı: kimlik bilgileri ve TOTP sırları (JSON, stdout).
 */
import "dotenv/config";
import { hash } from "@node-rs/argon2";
import { createPrismaClient } from "../src/client";
import { encryptField } from "../src/crypto";

if (process.env.NODE_ENV === "production") throw new Error("E2E seed üretimde çalıştırılamaz");

const prisma = createPrismaClient();
const PW = "E2E guvenli sifre 2026";
// RFC örnek sırları (yalnız test)
const SECRETS = {
  admin: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
  owner: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
  partner: "MFRGGZDFMZTWQ2LKNNWG23TPOBYXE43U",
  other: "KRUGKIDROVUWG2ZAMJZG653OEBTG66BA",
  tax: "GAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQ",
  vendor: "ONSWG4TFOQQGC3TEEBXW65DIMVZHGIDB",
};

async function user(
  email: string,
  name: string,
  staffRole: "ADMIN" | "PARTNER" | "TAX_ADVISOR" | null,
  secret: string,
) {
  await prisma.user.deleteMany({ where: { email } });
  return prisma.user.create({
    data: {
      email,
      name,
      staffRole,
      passwordHash: await hash(PW, {
        memoryCost: 19456,
        timeCost: 2,
        parallelism: 1,
        algorithm: 2,
      }),
      twoFactorSecretEnc: encryptField(secret),
      twoFactorEnabledAt: new Date(),
    },
  });
}

async function main() {
  await prisma.tenant.deleteMany({ where: { slug: { in: ["e2e-tekstil", "e2e-diger"] } } });
  await prisma.rateLimit.deleteMany({});
  // Aşama 1 testi demo yöneticinin 2FA kurulumunu baştan yapar
  await prisma.user.updateMany({
    where: { email: "admin@avrupadasat.local" },
    data: {
      twoFactorSecretEnc: null,
      twoFactorEnabledAt: null,
      lastTotpStep: null,
      failedLogins: 0,
      lockedUntil: null,
    },
  });
  const tenant = await prisma.tenant.create({
    data: {
      name: "E2E Tekstil",
      slug: "e2e-tekstil",
      city: "Denizli",
      legalName: "E2E Tekstil San. Tic. A.Ş.",
      businessAddress: "Organize Sanayi 1, 20000 Denizli, Türkiye",
      packageCode: "PAZARA_GIRIS",
    },
  });
  const other = await prisma.tenant.create({
    data: { name: "E2E Diğer Firma", slug: "e2e-diger" },
  });
  await prisma.euResponsibleParty.create({
    data: {
      tenantId: tenant.id,
      importerModel: "OWN_DE_COMPANY",
      responsibleName: "E2E Tekstil GmbH",
      responsibleAddress: "Musterstraße 1, 10115 Berlin",
      responsibleEmail: "produkt@e2e-tekstil.test",
    },
  });
  const admin = await user("e2e-admin@avrupadasat.local", "E2E Yönetici", "ADMIN", SECRETS.admin);
  const owner = await user("e2e-owner@tekstil.test", "Zeynep Demir", null, SECRETS.owner);
  const partner = await user("e2e-partner@depo.test", "Depo Partner", "PARTNER", SECRETS.partner);
  const otherOwner = await user("e2e-other@diger.test", "Diğer Sahip", null, SECRETS.other);
  await prisma.membership.create({
    data: { userId: owner.id, tenantId: tenant.id, role: "CLIENT_OWNER" },
  });
  await prisma.membership.create({
    data: { userId: otherOwner.id, tenantId: other.id, role: "CLIENT_OWNER" },
  });
  await prisma.partnerAssignment.create({ data: { userId: partner.id, tenantId: tenant.id } });
  const tax = await user("e2e-vergi@danisman.test", "Vergi Danışmanı", "TAX_ADVISOR", SECRETS.tax);
  await prisma.partnerAssignment.create({ data: { userId: tax.id, tenantId: tenant.id } });
  await prisma.registrationTask.createMany({
    data: [
      { tenantId: tenant.id, step: "VEKALETNAME", status: "TAMAM" },
      { tenantId: tenant.id, step: "APOSTIL", status: "TAMAM" },
      { tenantId: tenant.id, step: "NOTER", status: "TAMAM" },
      { tenantId: tenant.id, step: "TICARET_SICILI", status: "TAMAM" },
      { tenantId: tenant.id, step: "VERGI_NO", status: "SURUYOR" },
      { tenantId: tenant.id, step: "UST_ID", status: "BEKLIYOR" },
      { tenantId: tenant.id, step: "EORI", status: "BEKLIYOR" },
      { tenantId: tenant.id, step: "LUCID", status: "BEKLIYOR" },
    ],
  });
  // Dropship katalog tedarikçisi (D2 e2e): onaylı, bir yayında ürün
  await prisma.vendor.deleteMany({ where: { email: "e2e-vendor@ornek.de" } });
  const vendorUser = await user("e2e-vendor@ornek.de", "Murat Kilim", null, SECRETS.vendor);
  const vendor = await prisma.vendor.create({
    data: {
      name: "E2E Bakır Atölyesi",
      legalName: "E2E Bakır Atölyesi Ltd. Şti.",
      email: "e2e-vendor@ornek.de",
      phone: "+90 342 000 00 00",
      city: "Gaziantep",
      status: "APPROVED",
      approvedAt: new Date(),
      termsAcceptedAt: new Date(),
      members: { create: { userId: vendorUser.id, role: "OWNER" } },
    },
  });
  await prisma.catalogProduct.create({
    data: {
      vendorId: vendor.id,
      slug: "e2e-bakir-cezve",
      title: "E2E bakır cezve",
      descriptionTr: "Elde dövme bakır cezve, 300 ml, ahşap sap.",
      category: "ev-mutfak",
      gpsrManufacturer: "E2E Bakır Atölyesi Ltd. Şti., Gaziantep",
      gpsrResponsible: "E2E Import GmbH, Musterstraße 1, 10115 Berlin",
      titleDe: "E2E Kupfer-Mokkakanne",
      descriptionDe: "Handgeschmiedete Mokkakanne aus Kupfer, 300 ml, mit Holzgriff.",
      bulletsDe: "Kupfer, innen verzinnt\n300 ml",
      shopEnabled: true,
      status: "APPROVED",
      approvedAt: new Date(),
      createdById: vendorUser.id,
      variants: {
        create: {
          vendorSku: "E2E-CZV",
          wholesaleCents: 1000,
          rrpCents: 2990,
          stock: 25,
          weightGrams: 400,
        },
      },
    },
  });
  const os = await prisma.shipment.create({
    data: { tenantId: other.id, reference: "GIZLI-1", pallets: 3 },
  });
  process.stdout.write(
    JSON.stringify({
      password: PW,
      admin: { email: admin.email, secret: SECRETS.admin },
      owner: { email: owner.email, secret: SECRETS.owner },
      partner: { email: partner.email, secret: SECRETS.partner },
      tax: { email: tax.email, secret: SECRETS.tax },
      vendor: { email: vendorUser.email, secret: SECRETS.vendor, vendorId: vendor.id },
      other: { email: otherOwner.email, secret: SECRETS.other },
      tenantId: tenant.id,
      otherTenantId: other.id,
      otherShipmentId: os.id,
    }) + "\n",
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
