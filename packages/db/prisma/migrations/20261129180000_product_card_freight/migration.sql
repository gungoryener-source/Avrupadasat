-- Faz 4a: ürün kartı alanları ve sevkiyat nakliye alanları
-- AlterTable
ALTER TABLE "Shipment" ADD COLUMN     "cmrNo" TEXT,
ADD COLUMN     "customsRef" TEXT,
ADD COLUMN     "freightCostCents" INTEGER;

-- AlterTable
ALTER TABLE "StockItem" ADD COLUMN     "category" TEXT,
ADD COLUMN     "costCents" INTEGER,
ADD COLUMN     "gpsrManufacturer" TEXT,
ADD COLUMN     "gpsrResponsible" TEXT,
ADD COLUMN     "gpsrWarnings" TEXT,
ADD COLUMN     "grossWeightG" INTEGER,
ADD COLUMN     "heightMm" INTEGER,
ADD COLUMN     "hsCode" TEXT,
ADD COLUMN     "lengthMm" INTEGER,
ADD COLUMN     "netWeightG" INTEGER,
ADD COLUMN     "originCountry" TEXT,
ADD COLUMN     "priceCents" INTEGER,
ADD COLUMN     "widthMm" INTEGER;

