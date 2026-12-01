-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "lastReminderAt" TIMESTAMP(3),
ADD COLUMN     "reminderLevel" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "billingHold" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "billingHoldReason" TEXT,
ADD COLUMN     "cancelEffectiveOn" DATE,
ADD COLUMN     "cancelRequestedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SubscriptionPeriod" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "packageCode" "PackageCode",
    "startsOn" DATE NOT NULL,
    "endsOn" DATE,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SubscriptionPeriod_tenantId_startsOn_idx" ON "SubscriptionPeriod"("tenantId", "startsOn");

-- AddForeignKey
ALTER TABLE "SubscriptionPeriod" ADD CONSTRAINT "SubscriptionPeriod_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Geri doldurma: paketi olan her firma için açık abonelik dilimi (başlangıç: firmanın oluşturulma günü)
INSERT INTO "SubscriptionPeriod" ("id", "tenantId", "packageCode", "startsOn", "note")
SELECT 'sub_' || md5(t."id"), t."id", t."packageCode", t."createdAt"::date, 'Mevcut paket (geçiş)'
FROM "Tenant" t
WHERE t."packageCode" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "SubscriptionPeriod" s WHERE s."tenantId" = t."id");
