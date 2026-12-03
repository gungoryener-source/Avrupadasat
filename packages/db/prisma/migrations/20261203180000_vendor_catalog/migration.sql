-- D1: platform tedarikçileri ve dropship kataloğu
CREATE TYPE "VendorStatus" AS ENUM ('APPLIED', 'APPROVED', 'SUSPENDED', 'REJECTED');
CREATE TYPE "CatalogStatus" AS ENUM ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'ARCHIVED');

CREATE TABLE "Vendor" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "legalName" TEXT NOT NULL,
    "taxId" TEXT,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'TR',
    "website" TEXT,
    "description" TEXT,
    "status" "VendorStatus" NOT NULL DEFAULT 'APPLIED',
    "reviewNote" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "termsAcceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Vendor_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Vendor_status_createdAt_idx" ON "Vendor"("status", "createdAt");

CREATE TABLE "VendorMember" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'OWNER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VendorMember_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "VendorMember_userId_key" ON "VendorMember"("userId");
CREATE INDEX "VendorMember_vendorId_idx" ON "VendorMember"("vendorId");
ALTER TABLE "VendorMember" ADD CONSTRAINT "VendorMember_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VendorMember" ADD CONSTRAINT "VendorMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "CatalogProduct" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "descriptionTr" TEXT NOT NULL,
    "titleDe" TEXT,
    "descriptionDe" TEXT,
    "bulletsDe" TEXT,
    "category" TEXT NOT NULL,
    "brand" TEXT,
    "originCountry" TEXT NOT NULL DEFAULT 'TR',
    "hsCode" TEXT,
    "gpsrManufacturer" TEXT NOT NULL,
    "gpsrResponsible" TEXT,
    "images" JSONB NOT NULL DEFAULT '[]',
    "status" "CatalogStatus" NOT NULL DEFAULT 'DRAFT',
    "reviewNote" TEXT,
    "submittedAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "shipFromTr" BOOLEAN NOT NULL DEFAULT true,
    "shipFromDe" BOOLEAN NOT NULL DEFAULT false,
    "handlingDays" INTEGER NOT NULL DEFAULT 2,
    "shopEnabled" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CatalogProduct_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CatalogProduct_slug_key" ON "CatalogProduct"("slug");
CREATE INDEX "CatalogProduct_status_category_idx" ON "CatalogProduct"("status", "category");
CREATE INDEX "CatalogProduct_vendorId_status_idx" ON "CatalogProduct"("vendorId", "status");
ALTER TABLE "CatalogProduct" ADD CONSTRAINT "CatalogProduct_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "CatalogVariant" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "vendorSku" TEXT NOT NULL,
    "optionLabel" TEXT,
    "ean" TEXT,
    "wholesaleCents" INTEGER NOT NULL,
    "rrpCents" INTEGER NOT NULL,
    "moq" INTEGER NOT NULL DEFAULT 1,
    "stock" INTEGER NOT NULL DEFAULT 0,
    "stockDe" INTEGER NOT NULL DEFAULT 0,
    "weightGrams" INTEGER NOT NULL,
    "lengthMm" INTEGER,
    "widthMm" INTEGER,
    "heightMm" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CatalogVariant_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CatalogVariant_productId_vendorSku_key" ON "CatalogVariant"("productId", "vendorSku");
CREATE INDEX "CatalogVariant_ean_idx" ON "CatalogVariant"("ean");
ALTER TABLE "CatalogVariant" ADD CONSTRAINT "CatalogVariant_productId_fkey" FOREIGN KEY ("productId") REFERENCES "CatalogProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;
