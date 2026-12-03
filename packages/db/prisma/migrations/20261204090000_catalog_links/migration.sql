-- D2: satıcı mağazası ↔ dropship kataloğu bağlantısı (yalnız ekleme; geri uyumlu)
ALTER TABLE "Supplier" ADD COLUMN "vendorId" TEXT;
ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_vendorId_fkey"
  FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "Supplier_tenantId_vendorId_key" ON "Supplier"("tenantId", "vendorId");

ALTER TABLE "StockItem" ADD COLUMN "catalogVariantId" TEXT;
ALTER TABLE "StockItem" ADD COLUMN "markupPct" INTEGER;
ALTER TABLE "StockItem" ADD COLUMN "markupFixedCents" INTEGER;
ALTER TABLE "StockItem" ADD COLUMN "priceRound99" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "StockItem" ADD CONSTRAINT "StockItem_catalogVariantId_fkey"
  FOREIGN KEY ("catalogVariantId") REFERENCES "CatalogVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "StockItem_tenantId_catalogVariantId_key" ON "StockItem"("tenantId", "catalogVariantId");
