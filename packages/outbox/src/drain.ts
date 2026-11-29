/**
 * Outbox'ı bir kez boşaltır. Worker döngüsü, web isteği sonrası `after()` ve cron aynı işlevi çağırır.
 * Birden fazla çağrı aynı anda çalışabilir (FOR UPDATE SKIP LOCKED); her satır tek kez işlenir.
 * Başarısız satır, artan bekleme ile (nextAttemptAt) en çok MAX_ATTEMPTS kez denenir.
 */
import type { PrismaClient } from "@avrupadasat/db";
import { MAX_ATTEMPTS, processRow, type OutboxRow, type Ports } from "./handlers";

/** n. başarısızlıktan sonraki bekleme: 1 dk, 5 dk, 30 dk, 2 sa (sonra kalıcı hata) */
export const BACKOFF_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 3600_000] as const;

export function nextAttemptDelay(attemptsAfterFailure: number): number {
  const i = Math.min(Math.max(attemptsAfterFailure, 1), BACKOFF_MS.length) - 1;
  return BACKOFF_MS[i]!;
}

export interface DrainResult {
  processed: number;
  sent: number;
  retried: number;
  failed: number;
}

export async function drainOutbox(
  prisma: PrismaClient,
  ports: Ports,
  opts: { batch?: number; maxBatches?: number; now?: () => Date } = {},
): Promise<DrainResult> {
  const batch = opts.batch ?? 20;
  const maxBatches = opts.maxBatches ?? 10;
  const now = opts.now ?? (() => new Date());
  const total: DrainResult = { processed: 0, sent: 0, retried: 0, failed: 0 };
  for (let b = 0; b < maxBatches; b++) {
    const n = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<OutboxRow[]>`
        SELECT id, type, "tenantId", payload, attempts FROM "OutboxEvent"
        WHERE "processedAt" IS NULL AND attempts < ${MAX_ATTEMPTS}
          AND ("nextAttemptAt" IS NULL OR "nextAttemptAt" <= ${now()})
        ORDER BY "createdAt" LIMIT ${batch}
        FOR UPDATE SKIP LOCKED`;
      for (const row of rows) {
        const outcome = await processRow(row, ports);
        total.processed++;
        if (outcome.kind === "done") total.sent++;
        else if (outcome.kind === "retry") total.retried++;
        else total.failed++;
        await tx.outboxEvent.update({
          where: { id: row.id },
          data:
            outcome.kind === "done"
              ? {
                  processedAt: now(),
                  attempts: { increment: 1 },
                  lastError: null,
                  nextAttemptAt: null,
                }
              : outcome.kind === "dead"
                ? { attempts: MAX_ATTEMPTS, lastError: outcome.error, nextAttemptAt: null }
                : {
                    attempts: { increment: 1 },
                    lastError: outcome.error,
                    nextAttemptAt: new Date(now().getTime() + nextAttemptDelay(row.attempts + 1)),
                  },
        });
      }
      return rows.length;
    });
    if (n < batch) break;
  }
  return total;
}

/** Kalıcı hatalı (veya bekleyen) olayları elle yeniden kuyruğa alır */
export async function requeueOutbox(prisma: PrismaClient, ids?: string[]): Promise<number> {
  const r = await prisma.outboxEvent.updateMany({
    where: {
      processedAt: null,
      attempts: { gte: MAX_ATTEMPTS },
      ...(ids?.length ? { id: { in: ids } } : {}),
    },
    data: { attempts: 0, nextAttemptAt: null },
  });
  return r.count;
}
