-- Faz 2: şirket kayıt numaraları tek kaynak + sistem görevleri
ALTER TABLE "Tenant" ADD COLUMN "eoriNumber" TEXT;
ALTER TABLE "Tenant" ADD COLUMN "lucidNumber" TEXT;
ALTER TABLE "Task" ADD COLUMN "systemKey" TEXT;
CREATE UNIQUE INDEX "Task_tenantId_systemKey_key" ON "Task"("tenantId", "systemKey");
