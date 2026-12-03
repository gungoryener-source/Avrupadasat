import { encryptLegacyInvoices, monthlyDraftRun, snapshotStorage } from "@/server/billing";
import { importChannelReturns, retryTrackingPushes, runChannelStock } from "@/server/channel-sync";
import { notifyMonthlyReconciliation } from "@/server/catalog-seller";
import { db } from "@/server/db";
import { routeDePurchaseOrders, syncStockDe } from "@/server/vendor-warehouse";
import { runDunning, syncSubscriptions } from "@/server/subscriptions";
import { rescanReturnPhotos } from "@/server/returns";
import { rescanPending } from "@/server/documents";
import { runOutbox } from "@/server/outbox";
import { syncOrders } from "@/server/orders";
import { runFollowUps } from "@/server/followups";
import { expireQuotes } from "@/server/quotes";
import { runReminders } from "@/server/reminders";
import { safeEqual } from "@/server/tokens";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Zamanlanmış işler (worker veya platform cron'u çağırır). CRON_SECRET ile korunur.
 * Vercel Cron GET ile ve "Authorization: Bearer <CRON_SECRET>" başlığıyla çağırır.
 */
export async function POST(req: Request, { params }: { params: Promise<{ job: string }> }) {
  const secret = process.env.CRON_SECRET ?? "";
  const auth = req.headers.get("authorization") ?? "";
  if (secret.length < 32 || !safeEqual(auth, `Bearer ${secret}`))
    return new Response("Yetkisiz", { status: 401 });
  const { job } = await params;
  if (job === "outbox") return Response.json(await runOutbox());
  if (job === "tarama")
    return Response.json({
      documents: await rescanPending(100),
      returnPhotos: await rescanReturnPhotos(100),
    });
  if (job === "hatirlatmalar")
    return Response.json({
      ...(await runReminders()),
      expiredQuotes: await expireQuotes(),
      followUps: await runFollowUps(),
    });
  if (job === "snapshot") return Response.json({ tenants: await snapshotStorage() });
  // Günlük: vadesi geçen faturalar için hatırlatma/ihtar + ileri tarihli paket değişiklikleri
  if (job === "tahsilat")
    return Response.json({
      dunning: await runDunning(),
      subscriptions: await syncSubscriptions(),
    });
  // Her ayın 1'i: önceki ayın fatura taslakları + finans görevi; eski düz tutarlar şifrelenir
  if (job === "fatura")
    return Response.json({
      ...(await monthlyDraftRun()),
      encrypted: await encryptLegacyInvoices(),
      // Dropship mutabakat bildirimi: ayın ilk günü (önceki ay)
      dropshipRecon: new Date().getUTCDate() === 1 ? await notifyMonthlyReconciliation() : 0,
    });
  if (job === "sync") {
    const now = new Date();
    // Üstel bekleme: art arda hata veren bağlantı süresi dolana kadar atlanır
    const conns = await db().marketplaceConnection.findMany({
      where: { status: "ACTIVE", OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }] },
    });
    const results = [];
    // Bir bağlantının hatası diğerlerini durdurmaz
    for (const c of conns)
      results.push({
        tenantId: c.tenantId,
        channel: c.channel,
        ...(await syncOrders(c.tenantId, c.channel).catch((e: unknown) => ({
          ok: false as const,
          reason: (e as Error).message.slice(0, 200),
        }))),
      });
    const returns = [];
    for (const c of conns.filter((c) => c.channel === "AMAZON" || c.channel === "EBAY"))
      returns.push({
        tenantId: c.tenantId,
        channel: c.channel,
        ...(await importChannelReturns(c.tenantId, c.channel).catch((e: unknown) => ({
          error: (e as Error).message.slice(0, 200),
        }))),
      });
    // D3: tedarikçi depo stoğu → katalog, bekleyen DE yönlendirmeleri
    const de = { routed: await routeDePurchaseOrders(), stockDe: await syncStockDe() };
    return Response.json({
      results,
      de,
      stock: await runChannelStock(now),
      tracking: await retryTrackingPushes(now),
      returns,
    });
  }
  return new Response("Bilinmeyen iş", { status: 404 });
}

export const GET = POST;
