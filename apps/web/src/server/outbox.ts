import { randomUUID } from "node:crypto";
import { parseEvent, type EventPayload, type EventType } from "@avrupadasat/core/events";
import type { Prisma } from "@avrupadasat/db";
import { createPorts, drainOutbox, type DrainResult } from "@avrupadasat/outbox";
import { after } from "next/server";
import { db } from "./db";
import { outboxRunner } from "./health";

/** Olayı, çağıran işlemin (transaction) içinde outbox'a yazar */
export async function emit<T extends EventType>(
  tx: Prisma.TransactionClient,
  type: T,
  payload: EventPayload<T>,
  opts: { tenantId?: string | null; idempotencyKey?: string } = {},
) {
  const parsed = parseEvent(type, payload);
  await tx.outboxEvent.create({
    data: {
      type,
      tenantId: opts.tenantId ?? null,
      payload: parsed as Prisma.InputJsonValue,
      idempotencyKey: opts.idempotencyKey ?? `${type}:${randomUUID()}`,
    },
  });
  kickOutbox();
}

let ports: ReturnType<typeof createPorts> | null = null;

/** Kuyruğu şimdi boşaltır (cron ve "Yeniden dene" düğmesi kullanır) */
export async function runOutbox(): Promise<DrainResult> {
  ports ??= createPorts();
  return drainOutbox(db(), ports);
}

/**
 * Kuyruk web uygulamasında işleniyorsa, yanıt gönderildikten sonra boşaltmayı planlar.
 * İstek kapsamı dışında (betik, test) sessizce hiçbir şey yapmaz; cron yine toplar.
 * Aynı istekte birden fazla çağrı güvenlidir: satırlar FOR UPDATE SKIP LOCKED ile tek kez işlenir.
 */
export function kickOutbox() {
  if (outboxRunner() !== "web") return;
  try {
    after(async () => {
      try {
        await runOutbox();
      } catch (e) {
        console.error("[outbox] boşaltılamadı", e instanceof Error ? e.message : e);
      }
    });
  } catch {
    // istek kapsamı yok
  }
}
