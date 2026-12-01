/**
 * Rapor/teklif sonrası takip e-postaları (Faz 6d). Kural core/followup'ta; burada durum
 * kaydı, abonelikten çıkma bağlantısı ve günlük gönderim işi var.
 */
import { createHmac } from "node:crypto";
import { nextFollowUp, type FollowUpKind } from "@avrupadasat/core/followup";
import type { Prisma } from "@avrupadasat/db";
import { db } from "./db";
import { emit } from "./outbox";
import { safeEqual } from "./tokens";

type Tx = Prisma.TransactionClient;

export async function startFollowUp(tx: Tx, leadId: string, kind: FollowUpKind, at = new Date()) {
  await tx.lead.update({
    where: { id: leadId },
    data: {
      followUpKind: kind,
      followUpAnchorAt: at,
      followUpStep: 0,
      followUpStoppedAt: null,
      expiryNoticeSentAt: null,
    },
  });
}

/** Müşteri yanıt verdi veya talep kapandı: dizi durur (yeni rapor/teklif yeniden başlatır) */
export async function stopFollowUp(tx: Tx, leadId: string, at = new Date()) {
  await tx.lead.updateMany({
    where: { id: leadId, followUpStoppedAt: null },
    data: { followUpStoppedAt: at },
  });
}

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET tanımlı değil");
  return s;
}

/** Abonelikten çıkma bağlantısı: talep kimliği + HMAC (saklama gerektirmez, tahmin edilemez) */
export function unsubscribeToken(leadId: string): string {
  const sig = createHmac("sha256", secret()).update(`unsub:${leadId}`).digest("base64url");
  return `${leadId}.${sig.slice(0, 32)}`;
}

export function verifyUnsubscribe(token: string): string | null {
  const [id, sig] = token.split(".");
  if (!id || !sig || id.length > 40) return null;
  const expected = unsubscribeToken(id).split(".")[1]!;
  return safeEqual(sig, expected) ? id : null;
}

export async function unsubscribe(token: string): Promise<boolean> {
  const id = verifyUnsubscribe(token);
  if (!id) return false;
  const r = await db().lead.updateMany({
    where: { id, unsubscribedAt: null },
    data: { unsubscribedAt: new Date() },
  });
  return (
    r.count > 0 || Boolean(await db().lead.findUnique({ where: { id }, select: { id: true } }))
  );
}

/** Günlük iş: zamanı gelen takip e-postalarını kuyruğa yazar. Döner: gönderilen sayı */
export async function runFollowUps(now = new Date()): Promise<number> {
  const leads = await db().lead.findMany({
    where: {
      followUpKind: { not: null },
      followUpStoppedAt: null,
      unsubscribedAt: null,
      status: { in: ["REPORT_SENT", "QUOTED"] },
    },
    include: {
      quotes: {
        where: { status: "SENT" },
        orderBy: { revision: "desc" },
        take: 1,
        select: { number: true, validUntil: true },
      },
    },
    take: 1000,
  });
  let sent = 0;
  for (const l of leads) {
    const quote = l.quotes[0] ?? null;
    const d = nextFollowUp(
      {
        kind: l.followUpKind as FollowUpKind,
        anchorAt: l.followUpAnchorAt,
        step: l.followUpStep,
        stoppedAt: l.followUpStoppedAt,
        unsubscribedAt: l.unsubscribedAt,
        marketingConsent: l.marketingConsent,
        quoteValidUntil: quote?.validUntil ?? null,
        expiryNoticeSent: Boolean(l.expiryNoticeSentAt),
      },
      now,
    );
    if (!d.send) continue;
    await db().$transaction(async (tx) => {
      // Koşullu güncelleme: eşzamanlı iki çalıştırma aynı adımı iki kez göndermez
      const upd =
        d.type === "sequence"
          ? await tx.lead.updateMany({
              where: { id: l.id, followUpStep: l.followUpStep, followUpStoppedAt: null },
              data: { followUpStep: d.step },
            })
          : await tx.lead.updateMany({
              where: { id: l.id, expiryNoticeSentAt: null },
              data: { expiryNoticeSentAt: now },
            });
      if (upd.count !== 1) return;
      await emit(
        tx,
        "followup.due.v1",
        {
          leadId: l.id,
          email: l.email,
          companyName: l.companyName,
          kind: d.type === "sequence" ? d.kind : "quote",
          step: d.type === "sequence" ? d.step : 0,
          quoteNumber: quote?.number,
          validUntil: quote?.validUntil.toISOString(),
          unsubscribeToken: unsubscribeToken(l.id),
        },
        {
          idempotencyKey: `followup:${l.id}:${d.type === "sequence" ? `${l.followUpKind}-${d.step}-${l.followUpAnchorAt?.getTime()}` : `expiry-${quote?.number}`}`,
        },
      );
      sent++;
    });
  }
  return sent;
}
