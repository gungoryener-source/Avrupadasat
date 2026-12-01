-- Faz 6c: teklif revizyonları, müşteri reddi ve soruları, sözleşme kaydı ayrıntıları
ALTER TYPE "QuoteStatus" ADD VALUE IF NOT EXISTS 'SUPERSEDED';

ALTER TABLE "Quote"
  ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "revisionOfId" TEXT,
  ADD COLUMN "rejectedAt" TIMESTAMP(3),
  ADD COLUMN "rejectReason" TEXT,
  ADD COLUMN "rejectNote" TEXT,
  ADD COLUMN "attribution" JSONB NOT NULL DEFAULT '{}';
CREATE INDEX "Quote_leadId_revision_idx" ON "Quote"("leadId", "revision");

CREATE TABLE "QuoteQuestion" (
    "id" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "askedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMP(3),
    "answeredBy" TEXT,
    CONSTRAINT "QuoteQuestion_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "QuoteQuestion_quoteId_askedAt_idx" ON "QuoteQuestion"("quoteId", "askedAt");
ALTER TABLE "QuoteQuestion" ADD CONSTRAINT "QuoteQuestion_quoteId_fkey"
  FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Contract"
  ADD COLUMN "termsHash" TEXT,
  ADD COLUMN "avvVersion" TEXT,
  ADD COLUMN "avvHash" TEXT,
  ADD COLUMN "legalName" TEXT,
  ADD COLUMN "address" TEXT,
  ADD COLUMN "signerTitle" TEXT,
  ADD COLUMN "authorityStatement" TEXT;

-- Geri doldurma: mevcut tekliflere talebin kaynak bilgisi
UPDATE "Quote" q SET "attribution" = l."attribution" FROM "Lead" l WHERE q."leadId" = l."id";
