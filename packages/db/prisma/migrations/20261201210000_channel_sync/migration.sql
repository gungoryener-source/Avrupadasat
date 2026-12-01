-- Faz 8: pazaryeri stok senkronu, yeniden deneme, takip bildirimi, kanal iadeleri
ALTER TABLE "MarketplaceConnection"
  ADD COLUMN "failCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "nextAttemptAt" TIMESTAMP(3),
  ADD COLUMN "stockSyncEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "stockBufferUnits" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lastStockPushAt" TIMESTAMP(3),
  ADD COLUMN "lastFullStockPushAt" TIMESTAMP(3),
  ADD COLUMN "stockPushError" TEXT,
  ADD COLUMN "lastReturnsSyncAt" TIMESTAMP(3);

ALTER TABLE "Order"
  ADD COLUMN "trackingPushedAt" TIMESTAMP(3),
  ADD COLUMN "trackingPushError" TEXT,
  ADD COLUMN "trackingPushAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "trackingNextAttemptAt" TIMESTAMP(3);

ALTER TABLE "ReturnRequest"
  ADD COLUMN "source" TEXT NOT NULL DEFAULT 'RETOURE',
  ADD COLUMN "externalReturnId" TEXT;
CREATE UNIQUE INDEX "ReturnRequest_tenantId_source_externalReturnId_key"
  ON "ReturnRequest"("tenantId", "source", "externalReturnId");

ALTER TABLE "StockItem" ADD COLUMN "stockChangedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "StockItem_tenantId_stockChangedAt_idx" ON "StockItem"("tenantId", "stockChangedAt");

-- Tetikleyiciler: miktar/rezerve değişince veya parti (SKT) değişince stockChangedAt güncellenir.
-- Uygulama kodunun her yolda hatırlamasına gerek kalmaz (mal kabul, sipariş, iade, sayım).
CREATE OR REPLACE FUNCTION stock_item_touch() RETURNS trigger AS $$
BEGIN
  IF NEW.quantity IS DISTINCT FROM OLD.quantity OR NEW.reserved IS DISTINCT FROM OLD.reserved THEN
    NEW."stockChangedAt" := now();
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER stock_item_touch BEFORE UPDATE ON "StockItem"
  FOR EACH ROW EXECUTE FUNCTION stock_item_touch();

CREATE OR REPLACE FUNCTION stock_lot_touch() RETURNS trigger AS $$
DECLARE r RECORD;
BEGIN
  r := COALESCE(NEW, OLD);
  UPDATE "StockItem" SET "stockChangedAt" = now()
    WHERE "tenantId" = r."tenantId" AND sku = r.sku;
  RETURN NULL;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER stock_lot_touch AFTER INSERT OR UPDATE OR DELETE ON "StockLot"
  FOR EACH ROW EXECUTE FUNCTION stock_lot_touch();

-- Geri doldurma: mevcut kargolanmış siparişlerin takip bildirimi yapılmış sayılır
UPDATE "Order" SET "trackingPushedAt" = "shippedAt" WHERE "shippedAt" IS NOT NULL AND "trackingNo" IS NOT NULL;
