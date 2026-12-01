-- CreateEnum
CREATE TYPE "InvoiceKind" AS ENUM ('INVOICE', 'CREDIT_NOTE');

-- CreateEnum
CREATE TYPE "VatMode" AS ENUM ('DOMESTIC', 'EU_REVERSE_CHARGE', 'NON_EU_NOT_TAXABLE');

-- DropIndex
DROP INDEX "Invoice_tenantId_period_key";

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "amountsEnc" TEXT,
ADD COLUMN     "buyerEnc" TEXT,
ADD COLUMN     "correctsId" TEXT,
ADD COLUMN     "kind" "InvoiceKind" NOT NULL DEFAULT 'INVOICE',
ADD COLUMN     "vatMode" "VatMode" NOT NULL DEFAULT 'DOMESTIC',
ALTER COLUMN "lines" DROP NOT NULL,
ALTER COLUMN "netCents" DROP NOT NULL,
ALTER COLUMN "vatCents" DROP NOT NULL,
ALTER COLUMN "grossCents" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "vatMode" "VatMode" NOT NULL DEFAULT 'DOMESTIC';

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_correctsId_key" ON "Invoice"("correctsId");

-- CreateIndex
CREATE INDEX "Invoice_tenantId_period_idx" ON "Invoice"("tenantId", "period");

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_correctsId_fkey" FOREIGN KEY ("correctsId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Mevcut ayarın karşılığı: KDV oranı 0 olan firmalar ve faturaları "AB dışı, vergiye tabi değil"
-- olarak işaretlenir (finans ekibi panelden değiştirebilir)
UPDATE "Tenant" SET "vatMode" = 'NON_EU_NOT_TAXABLE' WHERE "vatRatePct" = 0;
UPDATE "Invoice" SET "vatMode" = 'NON_EU_NOT_TAXABLE' WHERE "vatRatePct" = 0;
