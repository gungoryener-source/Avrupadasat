-- Faz 6a: CRM hattı — görüşme aşaması, sorumlu, aşama geçmişi, rapor süresi, kayıp nedeni
ALTER TYPE "LeadStatus" ADD VALUE IF NOT EXISTS 'CONTACTED' AFTER 'NEW';

ALTER TABLE "Lead"
  ADD COLUMN "assigneeId" TEXT,
  ADD COLUMN "stageChangedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "reportDueAt" TIMESTAMP(3),
  ADD COLUMN "overdueNotifiedAt" TIMESTAMP(3),
  ADD COLUMN "lostReason" TEXT,
  ADD COLUMN "lostNote" TEXT,
  ADD COLUMN "closedAt" TIMESTAMP(3);

CREATE INDEX "Lead_assigneeId_status_idx" ON "Lead"("assigneeId", "status");

CREATE TABLE "LeadStageChange" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "fromStatus" "LeadStatus",
    "toStatus" "LeadStatus" NOT NULL,
    "actorUserId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LeadStageChange_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "LeadStageChange_leadId_at_idx" ON "LeadStageChange"("leadId", "at");
CREATE INDEX "LeadStageChange_toStatus_at_idx" ON "LeadStageChange"("toStatus", "at");
ALTER TABLE "LeadStageChange" ADD CONSTRAINT "LeadStageChange_leadId_fkey"
  FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Geri doldurma: mevcut taleplerde aşama zamanı = oluşturma, rapor hedefi = +48 saat,
-- kapanmış taleplerde kapanış zamanı bilinmiyor → oluşturma; her talebe mevcut aşama kaydı.
UPDATE "Lead" SET "stageChangedAt" = "createdAt",
  "reportDueAt" = "createdAt" + INTERVAL '48 hours';
UPDATE "Lead" SET "closedAt" = "createdAt" WHERE "status" IN ('WON', 'LOST');
UPDATE "Lead" SET "lostReason" = 'OTHER' WHERE "status" = 'LOST' AND "lostReason" IS NULL;
INSERT INTO "LeadStageChange" ("id", "leadId", "fromStatus", "toStatus", "at")
  SELECT 'bf' || md5("id"), "id", NULL, "status", "createdAt" FROM "Lead";
