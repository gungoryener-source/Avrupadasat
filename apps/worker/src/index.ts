/**
 * Outbox işleyici. Birden fazla worker aynı anda çalışabilir (FOR UPDATE SKIP LOCKED).
 * E-posta sağlayıcısı MAIL_PROVIDER ile seçilir (bkz. packages/outbox/src/mailer.ts).
 * Vercel gibi sürekli süreç olmayan ortamlarda aynı işi web uygulaması yapar (after() + cron).
 */
import "dotenv/config";
import { getPrisma } from "@avrupadasat/db";
import { createPorts, drainOutbox, siteUrlFromEnv } from "@avrupadasat/outbox";

const POLL_MS = Number(process.env.WORKER_POLL_MS ?? 2000);
const ports = createPorts();

async function tick(): Promise<number> {
  const r = await drainOutbox(getPrisma(), ports, { maxBatches: 1 });
  return r.processed;
}

/** Zamanlanmış işler: web uygulamasının korumalı cron uç noktasını çağırır */
const CRON = [
  { job: "sync", everyMs: 15 * 60_000 },
  { job: "snapshot", everyMs: 24 * 3600_000 },
  { job: "hatirlatmalar", everyMs: 60 * 60_000 },
  { job: "tahsilat", everyMs: 24 * 3600_000 },
  // İdempotent: önceki ayın taslakları güncellenir, görev bir kez açılır
  { job: "fatura", everyMs: 24 * 3600_000 },
] as const;
const lastRun = new Map<string, number>();

async function runCron() {
  const secret = process.env.CRON_SECRET;
  const base = siteUrlFromEnv();
  if (!secret || !base) return;
  for (const c of CRON) {
    const last = lastRun.get(c.job) ?? 0;
    if (Date.now() - last < c.everyMs) continue;
    lastRun.set(c.job, Date.now());
    try {
      const res = await fetch(`${base}/api/cron/${c.job}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${secret}` },
        signal: AbortSignal.timeout(60_000),
      });
      console.info(`[cron] ${c.job} → ${res.status}`);
    } catch (e) {
      console.error(`[cron] ${c.job} hata`, e instanceof Error ? e.message : e);
    }
  }
}

let stopping = false;
process.on("SIGTERM", () => (stopping = true));
process.on("SIGINT", () => (stopping = true));

let lastBeat = 0;
async function heartbeat() {
  if (Date.now() - lastBeat < 30_000) return;
  lastBeat = Date.now();
  const seenAt = new Date();
  await getPrisma().systemHeartbeat.upsert({
    where: { name: "worker" },
    create: { name: "worker", seenAt },
    update: { seenAt },
  });
}

console.info(`Worker başladı (her ${POLL_MS} ms)`);
while (!stopping) {
  try {
    await heartbeat();
    await runCron();
    const n = await tick();
    if (n === 0) await new Promise((r) => setTimeout(r, POLL_MS));
  } catch (e) {
    console.error("Worker hatası", e instanceof Error ? e.message : e);
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}
await getPrisma().$disconnect();
