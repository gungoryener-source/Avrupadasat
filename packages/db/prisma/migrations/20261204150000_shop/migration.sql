-- D4: /shop mağazası (yalnız ekleme; geri uyumlu)
ALTER TABLE "Tenant" ADD COLUMN "systemRole" TEXT;
CREATE UNIQUE INDEX "Tenant_systemRole_key" ON "Tenant"("systemRole");

CREATE TYPE "ShopOrderStatus" AS ENUM ('PENDING_PAYMENT', 'PAID', 'SHIPPED', 'CANCELED');

CREATE TABLE "ShopOrder" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenEnc" TEXT NOT NULL,
    "emailHash" TEXT NOT NULL,
    "dataEnc" TEXT NOT NULL,
    "status" "ShopOrderStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "paymentProvider" TEXT NOT NULL,
    "paymentRef" TEXT,
    "paidAt" TIMESTAMP(3),
    "orderId" TEXT,
    "carrier" TEXT,
    "trackingNo" TEXT,
    "shippedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ShopOrder_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ShopOrder_number_key" ON "ShopOrder"("number");
CREATE UNIQUE INDEX "ShopOrder_tokenHash_key" ON "ShopOrder"("tokenHash");
CREATE UNIQUE INDEX "ShopOrder_orderId_key" ON "ShopOrder"("orderId");
CREATE INDEX "ShopOrder_status_createdAt_idx" ON "ShopOrder"("status", "createdAt");
CREATE INDEX "ShopOrder_emailHash_idx" ON "ShopOrder"("emailHash");
