/**
 * Alıcı iade portalı (/retoure) ve iade raporları.
 * Alıcı sipariş no + posta koduyla doğrulanır; doğrulama süreli, imzalı bir anahtar verir
 * (oturum yok, hesap yok). Hatalı denemelerde siparişin var olup olmadığı belli edilmez.
 */
import { createHmac, randomInt } from "node:crypto";
import {
  isReturnReason,
  normalizeOrderNo,
  returnRate,
  returnWindowOpen,
  rmaCode,
  SELLER_FAULT,
  zipMatches,
  type ReturnReasonCode,
} from "@avrupadasat/core/returns";
import { encryptField } from "@avrupadasat/db/crypto";
import { forTenant } from "@avrupadasat/db";
import { audit } from "./audit";
import { db } from "./db";
import { detectType, scanBuffer, signingSecret, storedScanStatus } from "./files";
import { shipTo } from "./orders";
import { getObject, putObject } from "./storage";
import { safeEqual } from "./tokens";

const TOKEN_TTL_SEC = 60 * 60;
export const MAX_PHOTOS = 3;
/** Tarayıcı fotoğrafı küçültür; sunucu yine sınırlar (3 × 3 MB < istek sınırı) */
export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

/* ───────────── Doğrulama anahtarı ───────────── */

function sign(payload: string) {
  return createHmac("sha256", signingSecret()).update(`retoure.${payload}`).digest("base64url");
}

export function returnToken(orderId: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + TOKEN_TTL_SEC;
  return `${orderId}.${exp}.${sign(`${orderId}.${exp}`)}`;
}

export function verifyReturnToken(token: string, now = Date.now()): string | null {
  const m = /^([a-z0-9]{10,40})\.(\d{9,11})\.([\w-]{20,})$/i.exec(token);
  if (!m) return null;
  const [, id, exp, sig] = m;
  if (Number(exp) * 1000 < now) return null;
  return safeEqual(sign(`${id}.${exp}`), sig!) ? id! : null;
}

/* ───────────── Sipariş bulma ───────────── */

export type LookupResult =
  { ok: true; token: string } | { ok: false; error: "not_found" | "window_closed" | "not_shipped" };

/**
 * Sipariş no + posta kodu. Sipariş numarası farklı firmalarda çakışabilir; posta kodu
 * eşleşen tek sipariş seçilir. Bulunamazsa ayrım yapılmadan "not_found".
 */
export async function lookupOrderForReturn(
  orderNoRaw: string,
  zipRaw: string,
  now = new Date(),
): Promise<LookupResult> {
  const orderNo = normalizeOrderNo(orderNoRaw);
  if (orderNo.length < 3 || zipRaw.trim().length < 3) return { ok: false, error: "not_found" };
  const candidates = await db().order.findMany({
    where: { externalId: { equals: orderNo, mode: "insensitive" } },
    select: { id: true, shipToEnc: true, status: true, shippedAt: true },
    take: 20,
  });
  const match = candidates.filter((o) => {
    try {
      return zipMatches(zipRaw, shipTo(o.shipToEnc).zip);
    } catch {
      return false;
    }
  });
  if (match.length !== 1) return { ok: false, error: "not_found" };
  const o = match[0]!;
  if (o.status !== "SHIPPED" && o.status !== "DELIVERED")
    return { ok: false, error: "not_shipped" };
  if (!returnWindowOpen(o.shippedAt, now)) return { ok: false, error: "window_closed" };
  return { ok: true, token: returnToken(o.id) };
}

/** Alıcının görebileceği sipariş özeti: iade edilebilir satırlar (adres gösterilmez) */
export async function returnableOrder(orderId: string) {
  const o = await db().order.findUnique({
    where: { id: orderId },
    include: {
      lines: true,
      tenant: { select: { name: true, legalName: true } },
      returnRequests: { select: { rmaCode: true, createdAt: true } },
    },
  });
  if (!o) return null;
  const [items, prior] = await Promise.all([
    db().stockItem.findMany({
      where: { tenantId: o.tenantId, sku: { in: o.lines.map((l) => l.sku) } },
      select: { sku: true, name: true },
    }),
    db().returnItem.groupBy({
      by: ["sku"],
      where: { tenantId: o.tenantId, orderId: o.id },
      _sum: { quantity: true },
    }),
  ]);
  const used = new Map(prior.map((p) => [p.sku, p._sum.quantity ?? 0]));
  return {
    id: o.id,
    tenantId: o.tenantId,
    orderNo: o.externalId,
    seller: o.tenant.legalName ?? o.tenant.name,
    shippedAt: o.shippedAt,
    previous: o.returnRequests,
    lines: o.lines.map((l) => ({
      sku: l.sku,
      name: items.find((i) => i.sku === l.sku)?.name ?? l.sku,
      ordered: l.quantity,
      returnable: Math.max(0, l.quantity - (used.get(l.sku) ?? 0)),
    })),
  };
}

/* ───────────── Talep oluşturma ───────────── */

export type ReturnRequestInput = {
  items: { sku: string; quantity: number; reason: string }[];
  comment?: string;
  email?: string;
  photos: { name: string; data: Buffer }[];
};

export type CreateResult =
  { ok: true; rmaCode: string; quarantined: number } | { ok: false; error: string };

function photoType(buf: Buffer): string | null {
  const t = detectType(buf);
  if (t && (t.mime === "image/jpeg" || t.mime === "image/png")) return t.mime;
  if (
    buf.subarray(0, 4).toString("latin1") === "RIFF" &&
    buf.subarray(8, 12).toString("latin1") === "WEBP"
  )
    return "image/webp";
  return null;
}

/** Hata metinleri alıcıya gider: Almanca */
export async function createReturnRequest(
  token: string,
  input: ReturnRequestInput,
  now = new Date(),
): Promise<CreateResult> {
  const orderId = verifyReturnToken(token, now.getTime());
  if (!orderId) return { ok: false, error: "Sitzung abgelaufen. Bitte Bestellung erneut suchen." };
  const o = await returnableOrder(orderId);
  if (!o) return { ok: false, error: "Bestellung nicht gefunden." };
  if (!returnWindowOpen(o.shippedAt, now))
    return { ok: false, error: "Die Rückgabefrist für diese Bestellung ist abgelaufen." };
  const wanted = input.items.filter((i) => i.quantity > 0);
  if (!wanted.length) return { ok: false, error: "Bitte mindestens einen Artikel auswählen." };
  for (const w of wanted) {
    const line = o.lines.find((l) => l.sku === w.sku);
    if (!line) return { ok: false, error: "Ungültiger Artikel." };
    if (!Number.isInteger(w.quantity) || w.quantity > line.returnable)
      return { ok: false, error: `${line.name}: höchstens ${line.returnable} Stück rücksendbar.` };
    if (!isReturnReason(w.reason))
      return { ok: false, error: `${line.name}: bitte einen Rückgabegrund wählen.` };
  }
  const email = input.email?.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))
    return { ok: false, error: "E-Mail-Adresse ist ungültig." };
  const photos = input.photos.filter((p) => p.data.length > 0);
  if (photos.length > MAX_PHOTOS) return { ok: false, error: `Höchstens ${MAX_PHOTOS} Fotos.` };
  const stored: { storageKey: string; mime: string; sizeBytes: number; scanStatus: string }[] = [];
  for (const p of photos) {
    if (p.data.length > MAX_PHOTO_BYTES)
      return { ok: false, error: "Ein Foto ist zu groß (höchstens 3 MB)." };
    const mime = photoType(p.data);
    if (!mime) return { ok: false, error: "Nur Fotos im Format JPG, PNG oder WebP." };
    const scan = await scanBuffer(p.data);
    if (scan === "infected") return { ok: false, error: "Eine Datei wurde abgelehnt." };
    stored.push({
      storageKey: await putObject(p.data),
      mime,
      sizeBytes: p.data.length,
      scanStatus: storedScanStatus(scan),
    });
  }
  let code = rmaCode(randomInt);
  for (let i = 0; i < 3 && (await db().returnRequest.findUnique({ where: { rmaCode: code } })); i++)
    code = rmaCode(randomInt);
  const req = await db().$transaction(async (tx) => {
    const r = await tx.returnRequest.create({
      data: {
        tenantId: o.tenantId,
        orderId: o.id,
        rmaCode: code,
        emailEnc: email ? encryptField(email) : null,
        comment: input.comment?.trim().slice(0, 1000) || null,
      },
    });
    await tx.returnItem.createMany({
      data: wanted.map((w) => ({
        tenantId: o.tenantId,
        orderId: o.id,
        requestId: r.id,
        sku: w.sku,
        quantity: w.quantity,
        reasonCode: w.reason as ReturnReasonCode,
        reason: null,
        status: "REQUESTED",
      })),
    });
    if (stored.length)
      await tx.returnPhoto.createMany({
        data: stored.map((p) => ({ ...p, tenantId: o.tenantId, requestId: r.id })),
      });
    await audit(
      {
        actorUserId: null,
        tenantId: o.tenantId,
        action: "return.created",
        entity: "ReturnRequest",
        entityId: r.id,
        meta: { rma: code, items: wanted.length, photos: stored.length, source: "retoure" },
      },
      tx,
    );
    return r;
  });
  return {
    ok: true,
    rmaCode: req.rmaCode,
    quarantined: stored.filter((p) => p.scanStatus === "pending").length,
  };
}

/* ───────────── Ekip: teslim alma ───────────── */

/** Paket depoya ulaştı: talep kalemleri işlem kuyruğuna (RECEIVED) geçer */
export async function receiveReturnRequest(
  tenantId: string,
  requestId: string,
  actorUserId: string,
) {
  const t = forTenant(db(), tenantId);
  const r = await t.returnRequest.findFirst({ where: { id: requestId } });
  if (!r) return { ok: false as const, reason: "İade talebi bulunamadı" };
  if (r.receivedAt) return { ok: false as const, reason: "Zaten teslim alındı" };
  await db().$transaction(async (tx) => {
    await tx.returnRequest.update({ where: { id: r.id }, data: { receivedAt: new Date() } });
    await tx.returnItem.updateMany({
      where: { tenantId, requestId: r.id, status: "REQUESTED" },
      data: { status: "RECEIVED" },
    });
    await audit(
      {
        actorUserId,
        tenantId,
        action: "return.created",
        entity: "ReturnRequest",
        entityId: r.id,
        meta: { received: true },
      },
      tx,
    );
  });
  return { ok: true as const };
}

/* ───────────── Rapor ───────────── */

export type ReturnReportRow = {
  sku: string;
  name: string;
  shipped: number;
  returned: number;
  rate: number | null;
  sellerFault: number;
  reasons: Partial<Record<ReturnReasonCode, number>>;
};

/**
 * Ürün başına iade oranı ve neden dağılımı (son `days` gün). Gönderilen = o dönemde kargolanan
 * sipariş satırları; iade = o dönemde açılan iade kalemleri (alıcı talebi veya ekip kaydı).
 */
export async function returnReport(tenantId: string, days = 90, now = new Date()) {
  const from = new Date(now.getTime() - days * 86_400_000);
  const t = forTenant(db(), tenantId);
  const [shippedLines, returns, items] = await Promise.all([
    t.orderLine.findMany({
      where: { order: { shippedAt: { gte: from } } },
      select: { sku: true, quantity: true },
    }),
    t.returnItem.findMany({
      where: { createdAt: { gte: from } },
      select: { sku: true, quantity: true, reasonCode: true },
    }),
    t.stockItem.findMany({ select: { sku: true, name: true } }),
  ]);
  const rows = new Map<string, ReturnReportRow>();
  const row = (sku: string) => {
    let r = rows.get(sku);
    if (!r) {
      r = {
        sku,
        name: items.find((i) => i.sku === sku)?.name ?? sku,
        shipped: 0,
        returned: 0,
        rate: null,
        sellerFault: 0,
        reasons: {},
      };
      rows.set(sku, r);
    }
    return r;
  };
  for (const l of shippedLines) row(l.sku).shipped += l.quantity;
  const totals: Partial<Record<ReturnReasonCode | "UNKNOWN", number>> = {};
  for (const r of returns) {
    const x = row(r.sku);
    x.returned += r.quantity;
    const k = (r.reasonCode ?? "UNKNOWN") as ReturnReasonCode | "UNKNOWN";
    totals[k] = (totals[k] ?? 0) + r.quantity;
    if (r.reasonCode) {
      x.reasons[r.reasonCode] = (x.reasons[r.reasonCode] ?? 0) + r.quantity;
      if (SELLER_FAULT.includes(r.reasonCode)) x.sellerFault += r.quantity;
    }
  }
  const list = [...rows.values()]
    .map((r) => ({ ...r, rate: returnRate(r.returned, r.shipped) }))
    .filter((r) => r.shipped > 0 || r.returned > 0)
    .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || b.returned - a.returned);
  const shipped = list.reduce((s, r) => s + r.shipped, 0);
  const returned = list.reduce((s, r) => s + r.returned, 0);
  return { days, rows: list, totals, shipped, returned, rate: returnRate(returned, shipped) };
}

/** Karantinadaki iade fotoğraflarını yeniden tarar (cron "tarama" ile belgelerle birlikte) */
export async function rescanReturnPhotos(limit = 25) {
  const r = { scanned: 0, clean: 0, infected: 0 };
  const rows = await db().returnPhoto.findMany({
    where: { scanStatus: "pending" },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  for (const p of rows) {
    r.scanned++;
    let res: Awaited<ReturnType<typeof scanBuffer>> = "error";
    try {
      res = await scanBuffer(await getObject(p.storageKey));
    } catch {
      res = "error";
    }
    if (res === "clean" || res === "infected") {
      await db().returnPhoto.update({ where: { id: p.id }, data: { scanStatus: res } });
      r[res]++;
    }
  }
  return r;
}
