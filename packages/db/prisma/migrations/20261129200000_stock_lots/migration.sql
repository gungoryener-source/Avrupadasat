-- CreateEnum
CREATE TYPE "StocktakeStatus" AS ENUM ('OPEN', 'DONE', 'CANCELED');

-- AlterTable
ALTER TABLE "AsnLine" ADD COLUMN     "expiresAt" DATE,
ADD COLUMN     "lotNo" TEXT;

-- AlterTable
ALTER TABLE "OrderLine" ADD COLUMN     "lots" JSONB;

-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "lotNo" TEXT;

-- CreateTable
CREATE TABLE "StockLot" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "lotNo" TEXT,
    "expiresAt" DATE,
    "location" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "refId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StockLot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Stocktake" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "scope" TEXT,
    "status" "StocktakeStatus" NOT NULL DEFAULT 'OPEN',
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "completedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "Stocktake_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StocktakeLine" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "stocktakeId" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "lotId" TEXT,
    "lotNo" TEXT,
    "expiresAt" DATE,
    "location" TEXT,
    "expected" INTEGER NOT NULL,
    "counted" INTEGER,

    CONSTRAINT "StocktakeLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StockLot_tenantId_sku_idx" ON "StockLot"("tenantId", "sku");

-- CreateIndex
CREATE INDEX "StockLot_tenantId_expiresAt_idx" ON "StockLot"("tenantId", "expiresAt");

-- CreateIndex
CREATE INDEX "Stocktake_tenantId_status_idx" ON "Stocktake"("tenantId", "status");

-- CreateIndex
CREATE INDEX "StocktakeLine_stocktakeId_idx" ON "StocktakeLine"("stocktakeId");

-- CreateIndex
CREATE INDEX "StocktakeLine_tenantId_idx" ON "StocktakeLine"("tenantId");

-- AddForeignKey
ALTER TABLE "StocktakeLine" ADD CONSTRAINT "StocktakeLine_stocktakeId_fkey" FOREIGN KEY ("stocktakeId") REFERENCES "Stocktake"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Geri doldurma: mevcut stok, her ürün için tek "partisiz" parti olarak taşınır (toplamlar eşit kalır)
INSERT INTO "StockLot" ("id", "tenantId", "sku", "lotNo", "expiresAt", "location", "quantity", "createdAt", "updatedAt")
SELECT 'lot_' || md5(si."id"), si."tenantId", si."sku", NULL, NULL, si."location", si."quantity", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "StockItem" si
WHERE si."quantity" > 0
  AND NOT EXISTS (SELECT 1 FROM "StockLot" l WHERE l."tenantId" = si."tenantId" AND l."sku" = si."sku");

-- AddForeignKey
ALTER TABLE "Stocktake" ADD CONSTRAINT "Stocktake_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

