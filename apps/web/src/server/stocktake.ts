/**
 * Envanter sayımı. Açılışta firmanın (isteğe bağlı raf önekiyle sınırlı) partilerinin anlık
 * görüntüsü satır olarak alınır. Sayım okutarak veya elle yapılır; tamamlanınca fark
 * (sayılan − beklenen) o anki stoğa uygulanır. Böylece sayım sırasında giden siparişler ezilmez.
 */
import { can, canAccessTenant, isExternal, type Actor } from "@avrupadasat/core/roles";
import { forTenant } from "@avrupadasat/db";
import { audit } from "./audit";
import { isLabelCode, normalizeScan, parseShelfScan } from "./barcode";
import { db } from "./db";
import { addToLots, takeFromLot, takeFromLots } from "./lots";

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };

function staffCan(actor: Actor, tenantId: string) {
  return !actor.tenantId && can(actor.role, "stock.write") && canAccessTenant(actor, tenantId);
}

async function stocktakeFor(actor: Actor, id: string) {
  const st = await db().stocktake.findUnique({
    where: { id },
    include: { tenant: { select: { name: true } } },
  });
  if (!st || !staffCan(actor, st.tenantId)) return null;
  return st;
}

const SCOPE_RE = /^[A-Z0-9][A-Z0-9 ./-]{0,23}$/;

/** Yeni sayım; firmada açık sayım varsa yenisi açılmaz */
export async function openStocktake(
  actor: Actor,
  tenantId: string,
  scopeRaw: string,
  note?: string,
): Promise<R<{ id: string }>> {
  if (!staffCan(actor, tenantId)) return { ok: false, error: "Yetki yok" };
  const scope = scopeRaw.trim().toUpperCase() || null;
  if (scope && !SCOPE_RE.test(scope)) return { ok: false, error: "Raf öneki geçersiz" };
  const t = forTenant(db(), tenantId);
  if (await t.stocktake.findFirst({ where: { status: "OPEN" } }))
    return {
      ok: false,
      error: "Bu firmada açık bir sayım var; önce onu tamamlayın veya iptal edin",
    };
  const lots = await t.stockLot.findMany({
    where: {
      quantity: { gt: 0 },
      ...(scope ? { location: { startsWith: scope } } : {}),
    },
    orderBy: [{ location: "asc" }, { sku: "asc" }],
  });
  const st = await db().$transaction(async (tx) => {
    const st = await tx.stocktake.create({
      data: { tenantId, scope, note: note?.slice(0, 200) || null, createdById: actor.userId },
    });
    if (lots.length)
      await tx.stocktakeLine.createMany({
        data: lots.map((l) => ({
          tenantId,
          stocktakeId: st.id,
          sku: l.sku,
          lotId: l.id,
          lotNo: l.lotNo,
          expiresAt: l.expiresAt,
          location: l.location,
          expected: l.quantity,
        })),
      });
    await audit(
      {
        actorUserId: actor.userId,
        tenantId,
        action: "stocktake.opened",
        entity: "Stocktake",
        entityId: st.id,
        meta: { scope, lines: lots.length },
      },
      tx,
    );
    return st;
  });
  return { ok: true, id: st.id };
}

export type StocktakeLineView = {
  id: string;
  sku: string;
  name: string;
  lotNo: string | null;
  expiresAt: string | null;
  location: string | null;
  expected: number;
  counted: number | null;
};

export type StocktakeState = {
  id: string;
  tenantId: string;
  tenantName: string;
  scope: string | null;
  status: "OPEN" | "DONE" | "CANCELED";
  createdAt: string;
  lines: StocktakeLineView[];
};

export async function stocktakeState(actor: Actor, id: string): Promise<StocktakeState | null> {
  const st = await stocktakeFor(actor, id);
  if (!st) return null;
  const lines = await db().stocktakeLine.findMany({
    where: { stocktakeId: st.id, tenantId: st.tenantId },
    orderBy: [{ location: "asc" }, { sku: "asc" }, { expiresAt: "asc" }],
  });
  const items = await db().stockItem.findMany({
    where: { tenantId: st.tenantId, sku: { in: [...new Set(lines.map((l) => l.sku))] } },
    select: { sku: true, name: true },
  });
  const name = new Map(items.map((i) => [i.sku, i.name]));
  return {
    id: st.id,
    tenantId: st.tenantId,
    tenantName: st.tenant.name,
    scope: st.scope,
    status: st.status,
    createdAt: st.createdAt.toISOString(),
    lines: lines.map((l) => ({
      id: l.id,
      sku: l.sku,
      name: name.get(l.sku) ?? l.sku,
      lotNo: l.lotNo,
      expiresAt: l.expiresAt?.toISOString().slice(0, 10) ?? null,
      location: l.location,
      expected: l.expected,
      counted: l.counted,
    })),
  };
}

export type CountScanOutcome =
  | { ok: true; kind: "counted"; lineId: string; sku: string; name: string; added: number }
  | { ok: true; kind: "shelf"; location: string }
  | {
      ok: false;
      kind: "choose_lot";
      error: string;
      sku: string;
      options: { lineId: string; lotNo: string | null; expiresAt: string | null }[];
    }
  | { ok: false; kind: "error"; error: string };

/**
 * Okutma: raf etiketi → geçerli rafı değiştirir; ürün etiketi → o raftaki satıra +qty.
 * Ürünün o rafta birden fazla partisi varsa parti seçimi istenir (`lineId` ile tekrar çağrılır).
 * Listede olmayan ürün bulunursa (beklenen 0) yeni satır açılır.
 */
export async function countScan(
  actor: Actor,
  id: string,
  raw: string,
  location: string | null,
  qty: number,
  lineId?: string,
): Promise<CountScanOutcome> {
  const st = await stocktakeFor(actor, id);
  if (!st) return { ok: false, kind: "error", error: "Yetki yok" };
  if (st.status !== "OPEN") return { ok: false, kind: "error", error: "Sayım kapandı" };
  if (!Number.isInteger(qty) || qty < 1 || qty > 10000)
    return { ok: false, kind: "error", error: "Adet 1–10000 arası olmalı" };
  const shelf = parseShelfScan(raw);
  if (shelf) return { ok: true, kind: "shelf", location: shelf };
  const loc = location?.trim().toUpperCase() || null;
  if (lineId) {
    const line = await db().stocktakeLine.findFirst({
      where: { id: lineId, stocktakeId: st.id, tenantId: st.tenantId },
    });
    if (!line) return { ok: false, kind: "error", error: "Satır bulunamadı" };
    await bumpCount(line.id, qty);
    return {
      ok: true,
      kind: "counted",
      lineId: line.id,
      sku: line.sku,
      name: line.sku,
      added: qty,
    };
  }
  const code = normalizeScan(raw).slice(0, 64);
  if (!code) return { ok: false, kind: "error", error: "Kod boş" };
  const where = isLabelCode(code)
    ? { labelCode: code }
    : /^\d{8,14}$/.test(code)
      ? { ean: code }
      : { sku: { equals: raw.trim(), mode: "insensitive" as const } };
  const items = await db().stockItem.findMany({
    where: { tenantId: st.tenantId, ...where },
    select: { sku: true, name: true, location: true },
    take: 2,
  });
  if (items.length === 0) {
    const foreign =
      isLabelCode(code) &&
      (await db().stockItem.findUnique({ where: { labelCode: code }, select: { id: true } }));
    return {
      ok: false,
      kind: "error",
      error: foreign
        ? "Bu etiket başka bir firmanın ürününe ait. Ürünü ayırın."
        : `${code}: tanınmayan ürün`,
    };
  }
  if (items.length > 1)
    return { ok: false, kind: "error", error: "Birden fazla ürün eşleşti; depo etiketini okutun" };
  const item = items[0]!;
  const lines = await db().stocktakeLine.findMany({
    where: { stocktakeId: st.id, tenantId: st.tenantId, sku: item.sku },
  });
  const here = loc ? lines.filter((l) => l.location === loc) : lines;
  if (here.length > 1)
    return {
      ok: false,
      kind: "choose_lot",
      error: `${item.sku}: bu rafta ${here.length} parti var; okutulan partiyi seçin`,
      sku: item.sku,
      options: here.map((l) => ({
        lineId: l.id,
        lotNo: l.lotNo,
        expiresAt: l.expiresAt?.toISOString().slice(0, 10) ?? null,
      })),
    };
  let line = here[0];
  if (!line) {
    // Beklenmeyen yerde bulunan ürün: yeni satır (beklenen 0, parti bilinmiyor)
    line = await db().stocktakeLine.create({
      data: {
        tenantId: st.tenantId,
        stocktakeId: st.id,
        sku: item.sku,
        location: loc ?? item.location,
        expected: 0,
        counted: 0,
      },
    });
  }
  await bumpCount(line.id, qty);
  return { ok: true, kind: "counted", lineId: line.id, sku: item.sku, name: item.name, added: qty };
}

/** Eşzamanlı okutmalarda sayım kaybolmasın diye tek SQL ifadesi */
async function bumpCount(lineId: string, qty: number) {
  await db().$executeRaw`
    UPDATE "StocktakeLine" AS l SET "counted" = COALESCE(l."counted", 0) + ${qty}
    FROM "Stocktake" s
    WHERE l.id = ${lineId} AND s.id = l."stocktakeId" AND s.status = 'OPEN'`;
}

/** Elle sayım: satırın sayılan değerini ayarlar (boş → sayılmadı) */
export async function setCount(
  actor: Actor,
  id: string,
  lineId: string,
  counted: number | null,
): Promise<R> {
  const st = await stocktakeFor(actor, id);
  if (!st) return { ok: false, error: "Yetki yok" };
  if (st.status !== "OPEN") return { ok: false, error: "Sayım kapandı" };
  if (counted !== null && (!Number.isInteger(counted) || counted < 0 || counted > 1_000_000))
    return { ok: false, error: "Geçersiz adet" };
  const r = await db().stocktakeLine.updateMany({
    where: { id: lineId, stocktakeId: st.id, tenantId: st.tenantId },
    data: { counted },
  });
  return r.count ? { ok: true } : { ok: false, error: "Satır bulunamadı" };
}

/**
 * Sayımı stoğa işler. Sayılmamış satır varsa `uncountedAsZero` olmadan tamamlanmaz.
 * Sonuç, ürünün ayrılmış (siparişe bağlı) miktarının altına düşüyorsa durur.
 */
export async function completeStocktake(
  actor: Actor,
  id: string,
  uncountedAsZero: boolean,
): Promise<R<{ adjusted: number }>> {
  const st = await stocktakeFor(actor, id);
  if (!st) return { ok: false, error: "Yetki yok" };
  if (st.status !== "OPEN") return { ok: false, error: "Sayım zaten kapandı" };
  const lines = await db().stocktakeLine.findMany({
    where: { stocktakeId: st.id, tenantId: st.tenantId },
  });
  const uncounted = lines.filter((l) => l.counted === null);
  if (uncounted.length && !uncountedAsZero)
    return {
      ok: false,
      error: `${uncounted.length} satır sayılmadı. Sayın veya "sayılmayanları 0 kabul et" seçin.`,
    };
  const deltas = new Map<string, number>();
  for (const l of lines) {
    const d = (l.counted ?? 0) - l.expected;
    if (d) deltas.set(l.sku, (deltas.get(l.sku) ?? 0) + d);
  }
  const items = await db().stockItem.findMany({
    where: { tenantId: st.tenantId, sku: { in: [...deltas.keys()] } },
  });
  const below = items.filter((i) => i.quantity + (deltas.get(i.sku) ?? 0) < i.reserved);
  if (below.length)
    return {
      ok: false,
      error: `Sayım sonucu ayrılmış miktarın altında kalıyor: ${below
        .map((i) => i.sku)
        .join(", ")}. Bekleyen siparişleri kontrol edin.`,
    };
  let adjusted = 0;
  await db().$transaction(async (tx) => {
    for (const l of lines) {
      const counted = l.counted ?? 0;
      const delta = counted - l.expected;
      if (delta === 0) continue;
      const item = items.find((i) => i.sku === l.sku);
      if (!item) continue;
      if (delta > 0) {
        const lot = l.lotId
          ? await tx.stockLot.findFirst({ where: { id: l.lotId, tenantId: st.tenantId } })
          : null;
        if (lot)
          await tx.stockLot.update({
            where: { id: lot.id },
            data: { quantity: { increment: delta } },
          });
        else
          await addToLots(tx, st.tenantId, l.sku, delta, {
            lotNo: l.lotNo,
            expiresAt: l.expiresAt,
            location: l.location,
            refId: st.id,
          });
      } else {
        let left = -delta;
        if (l.lotId) {
          const lot = await tx.stockLot.findFirst({
            where: { id: l.lotId, tenantId: st.tenantId },
          });
          const take = Math.min(left, lot?.quantity ?? 0);
          if (take > 0) {
            await takeFromLot(tx, st.tenantId, l.lotId, take);
            left -= take;
          }
        }
        if (left > 0) await takeFromLots(tx, st.tenantId, l.sku, left, { includeExpired: true });
      }
      await tx.stockItem.update({
        where: { id: item.id },
        data: { quantity: { increment: delta } },
      });
      await tx.stockMovement.create({
        data: {
          tenantId: st.tenantId,
          sku: l.sku,
          delta,
          reason: "ADJUST",
          refId: st.id,
          lotNo: l.lotNo,
          note: `Envanter sayımı${l.location ? ` (${l.location})` : ""}: beklenen ${l.expected}, sayılan ${counted}`,
          actorUserId: actor.userId,
        },
      });
      adjusted++;
    }
    if (uncountedAsZero && uncounted.length)
      await tx.stocktakeLine.updateMany({
        where: { id: { in: uncounted.map((l) => l.id) } },
        data: { counted: 0 },
      });
    await tx.stocktake.update({
      where: { id: st.id },
      data: { status: "DONE", completedAt: new Date(), completedById: actor.userId },
    });
    await audit(
      {
        actorUserId: actor.userId,
        tenantId: st.tenantId,
        action: "stocktake.completed",
        entity: "Stocktake",
        entityId: st.id,
        meta: { adjusted, lines: lines.length },
      },
      tx,
    );
  });
  return { ok: true, adjusted };
}

export async function cancelStocktake(actor: Actor, id: string): Promise<R> {
  const st = await stocktakeFor(actor, id);
  if (!st) return { ok: false, error: "Yetki yok" };
  if (st.status !== "OPEN") return { ok: false, error: "Sayım zaten kapandı" };
  await db().stocktake.update({ where: { id: st.id }, data: { status: "CANCELED" } });
  await audit({
    actorUserId: actor.userId,
    tenantId: st.tenantId,
    action: "stocktake.canceled",
    entity: "Stocktake",
    entityId: st.id,
  });
  return { ok: true };
}

/** Ekip listesi: erişebildiği firmaların sayımları (dış rol yalnız atandığı firmalar) */
export async function listStocktakes(actor: Actor) {
  const scope = isExternal(actor.role)
    ? { tenantId: { in: [...(actor.partnerTenantIds ?? [])] } }
    : {};
  const rows = await db().stocktake.findMany({
    where: scope,
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      tenant: { select: { name: true } },
      lines: { select: { expected: true, counted: true } },
    },
  });
  return rows
    .filter((r) => canAccessTenant(actor, r.tenantId))
    .map((r) => ({
      id: r.id,
      tenantId: r.tenantId,
      tenantName: r.tenant.name,
      scope: r.scope,
      status: r.status,
      createdAt: r.createdAt,
      completedAt: r.completedAt,
      lines: r.lines.length,
      counted: r.lines.filter((l) => l.counted !== null).length,
      diffs: r.lines.filter((l) => l.counted !== null && l.counted !== l.expected).length,
    }));
}
