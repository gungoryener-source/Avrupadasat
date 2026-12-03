-- D3: tedarikçinin Almanya deposu hesabı ve PO gönderim yolu (yalnız ekleme; geri uyumlu)
ALTER TABLE "Tenant" ADD COLUMN "vendorId" TEXT;
CREATE UNIQUE INDEX "Tenant_vendorId_key" ON "Tenant"("vendorId");
ALTER TABLE "Tenant" ADD CONSTRAINT "Tenant_vendorId_fkey"
  FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "DropshipOrder" ADD COLUMN "route" TEXT NOT NULL DEFAULT 'TR';
ALTER TABLE "DropshipOrder" ADD COLUMN "warehouseOrderId" TEXT;
CREATE INDEX "DropshipOrder_route_warehouseOrderId_idx" ON "DropshipOrder"("route", "warehouseOrderId");
