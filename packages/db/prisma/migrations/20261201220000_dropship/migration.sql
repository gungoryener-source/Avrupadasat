-- Dropshipping: tedarikçiler, tedarikçi siparişleri, ürün gönderim modu
CREATE TYPE "FulfillmentMode" AS ENUM ('WAREHOUSE', 'DROPSHIP');
CREATE TYPE "DropshipStatus" AS ENUM ('OPEN', 'SHIPPED', 'CANCELLED');

ALTER TABLE "StockItem"
  ADD COLUMN "fulfillmentMode" "FulfillmentMode" NOT NULL DEFAULT 'WAREHOUSE',
  ADD COLUMN "supplierId" TEXT,
  ADD COLUMN "supplierSku" TEXT;

CREATE TABLE "Supplier" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'TR',
    "leadTimeDays" INTEGER NOT NULL DEFAULT 3,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "portalTokenHash" TEXT,
    "portalTokenEnc" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Supplier_portalTokenHash_key" ON "Supplier"("portalTokenHash");
CREATE INDEX "Supplier_tenantId_idx" ON "Supplier"("tenantId");

CREATE TABLE "DropshipOrder" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "status" "DropshipStatus" NOT NULL DEFAULT 'OPEN',
    "lines" JSONB NOT NULL,
    "valueCents" INTEGER NOT NULL DEFAULT 0,
    "dueBy" TIMESTAMP(3) NOT NULL,
    "carrier" TEXT,
    "trackingNo" TEXT,
    "shippedAt" TIMESTAMP(3),
    "trackingPushedAt" TIMESTAMP(3),
    "trackingPushError" TEXT,
    "remindedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DropshipOrder_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DropshipOrder_orderId_supplierId_key" ON "DropshipOrder"("orderId", "supplierId");
CREATE INDEX "DropshipOrder_tenantId_status_dueBy_idx" ON "DropshipOrder"("tenantId", "status", "dueBy");
CREATE INDEX "DropshipOrder_supplierId_status_idx" ON "DropshipOrder"("supplierId", "status");
ALTER TABLE "DropshipOrder" ADD CONSTRAINT "DropshipOrder_supplierId_fkey"
  FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
