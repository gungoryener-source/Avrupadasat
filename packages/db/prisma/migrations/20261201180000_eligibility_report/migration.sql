-- Faz 6b: Ücretsiz Avrupa Uygunluk Raporu
CREATE TYPE "ReportStatus" AS ENUM ('DRAFT', 'SENT');

CREATE TABLE "EligibilityReport" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "ReportStatus" NOT NULL DEFAULT 'DRAFT',
    "content" JSONB NOT NULL,
    "createdById" TEXT,
    "sentById" TEXT,
    "sentAt" TIMESTAMP(3),
    "publicTokenHash" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "viewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "EligibilityReport_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EligibilityReport_publicTokenHash_key" ON "EligibilityReport"("publicTokenHash");
CREATE UNIQUE INDEX "EligibilityReport_leadId_version_key" ON "EligibilityReport"("leadId", "version");
ALTER TABLE "EligibilityReport" ADD CONSTRAINT "EligibilityReport_leadId_fkey"
  FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
