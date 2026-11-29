-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "buyerCompany" TEXT,
ADD COLUMN     "buyerReference" TEXT,
ADD COLUMN     "labelKey" TEXT,
ADD COLUMN     "shippingCostCents" INTEGER,
ADD COLUMN     "weightG" INTEGER;
-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "commissionBps" JSONB;
