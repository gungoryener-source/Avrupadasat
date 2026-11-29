-- Outbox: artan beklemeli yeniden deneme
ALTER TABLE "OutboxEvent" ADD COLUMN "nextAttemptAt" TIMESTAMP(3);
