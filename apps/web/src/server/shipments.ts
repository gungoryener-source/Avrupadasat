import { assertEuPartyForInbound } from "./eu-party";
import { shipmentStages } from "@avrupadasat/core/events";
import {
  normalizeProduct,
  parseEuroToCents,
  PRODUCT_CSV_HEADERS,
  type ProductValues,
} from "@avrupadasat/core/product";
import { formatExpiry, lotRequired, normalizeLotNo, parseExpiry } from "@avrupadasat/core/lots";
import { forTenant, type ShipmentStage } from "@avrupadasat/db";
import { z } from "zod";
import { audit } from "./audit";
import { csvObjects } from "./csv";
import { db } from "./db";
import { addToLots, takeFromLots } from "./lots";
import { emit } from "./outbox";

export const asnInput = z.object({
  reference: z.string().trim().min(2).max(60),
  origin: z.string().trim().max(80).optional(),
  carrier: z.string().trim().max(80).optional(),
  cmrNo: z.string().trim().max(40).optional(),
  customsRef: z.string().trim().max(40).optional(),
  /** Nakliye maliyeti (euro cent) */
  freightCostCents: z.number().int().min(0).max(100_000_000).optional(),
  expectedAt: z.coerce.date().optional(),
  pallets: z.coerce.number().int().min(0).max(500),
  cartons: z.coerce.number().int().min(0).max(100_000),
  lines: z
    .array(
      z.object({
        sku: z.string().trim().min(1).max(60),
        quantity: z.number().int().min(1).max(1_000_000),
        lotNo: z.string().max(40).nullish(),
        expiresAt: z.date().nullish(),
      }),
    )
    .min(1, "En az bir ürün satırı gerekli")
    .max(1000),
});
export type AsnInput = z.infer<typeof asnInput>;

type AsnLineIn = { sku: string; quantity: number; lotNo?: string | null; expiresAt?: Date | null };

/**
 * "SKU;adet[;parti;SKT]" satırları veya başlıklı CSV (sku, adet/quantity, parti/lot, skt).
 * Aynı SKU tekrar ederse adetler toplanır; bir sevkiyatta ürün başına tek parti bildirilir.
 */
export function parseAsnLines(text: string): {
  lines: AsnLineIn[];
  errors: string[];
} {
  const errors: string[] = [];
  const raw = text.trim();
  if (!raw) return { lines: [], errors: ["Ürün satırı yok"] };
  const hasHeader = /^\uFEFF?\s*sku/i.test(raw);
  const objs = hasHeader
    ? csvObjects(raw)
    : raw.split(/\r?\n/).map((l) => {
        const [sku, q, lot, skt] = l.split(/[;,\t]/);
        return { sku: sku ?? "", adet: q ?? "", parti: lot ?? "", skt: skt ?? "" };
      });
  const map = new Map<string, AsnLineIn>();
  objs.forEach((o, i) => {
    const sku = (o.sku ?? "").trim();
    const q = Number((o.adet ?? o.quantity ?? o.miktar ?? "").replace(/\./g, ""));
    if (!sku) return;
    if (!Number.isInteger(q) || q <= 0) {
      errors.push(`Satır ${i + 1}: geçersiz adet (${sku})`);
      return;
    }
    const lotNo = normalizeLotNo(o.parti ?? o.lot);
    const expiresAt = parseExpiry(o.skt ?? o.expiry);
    if (lotNo === undefined) {
      errors.push(`Satır ${i + 1}: geçersiz parti no (${sku})`);
      return;
    }
    if (expiresAt === undefined) {
      errors.push(`Satır ${i + 1}: SKT GG.AA.YYYY biçiminde olmalı (${sku})`);
      return;
    }
    const prev = map.get(sku);
    if (prev) {
      if (
        (prev.lotNo ?? null) !== lotNo ||
        (prev.expiresAt?.getTime() ?? null) !== (expiresAt?.getTime() ?? null)
      ) {
        errors.push(
          `Satır ${i + 1}: ${sku} için farklı parti; bir sevkiyatta ürün başına tek parti`,
        );
        return;
      }
      prev.quantity += q;
    } else map.set(sku, { sku, quantity: q, lotNo, expiresAt });
  });
  return { lines: [...map.values()], errors };
}

export async function createAsn(tenantId: string, input: AsnInput, actorUserId: string) {
  const data = asnInput.parse(input);
  const hold = await db().tenant.findUnique({
    where: { id: tenantId },
    select: { billingHold: true },
  });
  if (hold?.billingHold)
    throw new Error(
      "Ödeme gecikmesi nedeniyle yeni sevkiyat bildirimi geçici olarak durduruldu. Açık faturanız ödenince açılır.",
    );
  await assertEuPartyForInbound(tenantId);
  const t = forTenant(db(), tenantId);
  if (await t.shipment.findFirst({ where: { reference: data.reference } })) {
    throw new Error("Bu referansla bir sevkiyat zaten var");
  }
  return db().$transaction(async (tx) => {
    const s = await tx.shipment.create({
      data: {
        tenantId,
        reference: data.reference,
        origin: data.origin ?? null,
        carrier: data.carrier ?? null,
        cmrNo: data.cmrNo || null,
        customsRef: data.customsRef || null,
        freightCostCents: data.freightCostCents ?? null,
        expectedAt: data.expectedAt ?? null,
        pallets: data.pallets,
        cartons: data.cartons,
        stage: "FABRIKA",
      },
    });
    await tx.asnLine.createMany({
      data: data.lines.map((l) => ({ ...l, tenantId, shipmentId: s.id })),
    });
    await tx.shipmentEvent.create({
      data: {
        tenantId,
        shipmentId: s.id,
        stage: "FABRIKA",
        note: "Sevkiyat bildirildi",
        actorUserId,
      },
    });
    // Katalogda olmayan SKU'lar stok kartı olarak açılır (miktar 0, mal kabulde artar)
    for (const l of data.lines) {
      await tx.stockItem.upsert({
        where: { tenantId_sku: { tenantId, sku: l.sku } },
        update: {},
        create: { tenantId, sku: l.sku, name: l.sku },
      });
    }
    await audit(
      {
        actorUserId,
        tenantId,
        action: "shipment.created",
        entity: "Shipment",
        entityId: s.id,
        meta: { lines: data.lines.length },
      },
      tx,
    );
    return s;
  });
}

export async function advanceStage(
  tenantId: string,
  shipmentId: string,
  stage: ShipmentStage,
  note: string | null,
  actorUserId: string,
) {
  if (!shipmentStages.includes(stage)) throw new Error("Geçersiz aşama");
  const t = forTenant(db(), tenantId);
  const s = await t.shipment.findFirst({ where: { id: shipmentId } });
  if (!s) throw new Error("Sevkiyat bulunamadı");
  await db().$transaction(async (tx) => {
    await tx.shipment.update({ where: { id: s.id }, data: { stage } });
    const ev = await tx.shipmentEvent.create({
      data: { tenantId, shipmentId: s.id, stage, note, actorUserId },
    });
    await emit(
      tx,
      "shipment.status_changed.v1",
      { shipmentId: s.id, stage, at: ev.at.toISOString() },
      { tenantId },
    );
    await audit(
      {
        actorUserId,
        tenantId,
        action: "shipment.updated",
        entity: "Shipment",
        entityId: s.id,
        meta: { stage },
      },
      tx,
    );
  });
}

/** Mal kabul: sayım sonuçları stoğa işlenir; hasarlı adet stoğa girmez */
export type ReceiveCount = {
  sku: string;
  receivedQty: number;
  damagedQty: number;
  /** Verilmezse ASN satırındaki parti/SKT kullanılır */
  lotNo?: string | null;
  expiresAt?: Date | null;
};

/**
 * Mal kabul öncesi parti kontrolü: gıda/kozmetik gibi kategorilerde sağlam kabul edilen
 * her ürünün parti no ve SKT'si olmalı. Döner: eksik SKU'lar.
 */
export async function receiveLotGaps(
  tenantId: string,
  shipmentId: string,
  counts: ReceiveCount[],
): Promise<string[]> {
  const t = forTenant(db(), tenantId);
  const s = await t.shipment.findFirst({ where: { id: shipmentId }, include: { lines: true } });
  if (!s) return [];
  const good = counts.filter((c) => c.receivedQty - c.damagedQty > 0);
  const items = await t.stockItem.findMany({
    where: { sku: { in: good.map((c) => c.sku) } },
    select: { sku: true, category: true },
  });
  const cat = new Map(items.map((i) => [i.sku, i.category]));
  const line = new Map(s.lines.map((l) => [l.sku, l]));
  return good
    .filter((c) => {
      if (!lotRequired(cat.get(c.sku))) return false;
      const l = line.get(c.sku);
      return !(c.lotNo ?? l?.lotNo) || !(c.expiresAt ?? l?.expiresAt);
    })
    .map((c) => c.sku);
}

export async function receiveShipment(
  tenantId: string,
  shipmentId: string,
  counts: ReceiveCount[],
  actorUserId: string,
) {
  const t = forTenant(db(), tenantId);
  const s = await t.shipment.findFirst({ where: { id: shipmentId }, include: { lines: true } });
  if (!s) throw new Error("Sevkiyat bulunamadı");
  if (s.receivedAt) throw new Error("Bu sevkiyatın mal kabulü zaten yapıldı");
  const bySku = new Map(s.lines.map((l) => [l.sku, l]));
  for (const c of counts) {
    if (!bySku.has(c.sku)) throw new Error(`ASN'de olmayan SKU: ${c.sku}`);
    if (c.receivedQty < 0 || c.damagedQty < 0 || c.damagedQty > c.receivedQty)
      throw new Error(`Geçersiz sayım: ${c.sku}`);
  }
  const gaps = await receiveLotGaps(tenantId, shipmentId, counts);
  if (gaps.length) throw new Error(`Parti no ve SKT zorunlu: ${gaps.join(", ")}`);
  await db().$transaction(async (tx) => {
    for (const c of counts) {
      const line = bySku.get(c.sku)!;
      const lotNo = c.lotNo !== undefined ? c.lotNo : line.lotNo;
      const expiresAt = c.expiresAt !== undefined ? c.expiresAt : line.expiresAt;
      await tx.asnLine.update({
        where: { id: line.id },
        data: { receivedQty: c.receivedQty, damagedQty: c.damagedQty, lotNo, expiresAt },
      });
      const good = c.receivedQty - c.damagedQty;
      if (good > 0) {
        const item = await tx.stockItem.update({
          where: { tenantId_sku: { tenantId, sku: c.sku } },
          data: { quantity: { increment: good } },
        });
        await addToLots(tx, tenantId, c.sku, good, {
          lotNo,
          expiresAt,
          location: item.location,
          refId: s.id,
        });
        await tx.stockMovement.create({
          data: {
            tenantId,
            sku: c.sku,
            delta: good,
            reason: "RECEIVE",
            refId: s.id,
            actorUserId,
            lotNo,
            note: expiresAt ? `SKT ${formatExpiry(expiresAt)}` : null,
          },
        });
      }
      if (c.damagedQty > 0) {
        await tx.stockMovement.create({
          data: {
            tenantId,
            sku: c.sku,
            delta: 0,
            reason: "DAMAGE",
            refId: s.id,
            actorUserId,
            note: `Mal kabulde ${c.damagedQty} adet hasarlı`,
          },
        });
      }
    }
    await tx.shipment.update({
      where: { id: s.id },
      data: { stage: "DEPO_KABUL", receivedAt: new Date() },
    });
    const ev = await tx.shipmentEvent.create({
      data: {
        tenantId,
        shipmentId: s.id,
        stage: "DEPO_KABUL",
        note: "Mal kabul tamamlandı",
        actorUserId,
      },
    });
    await emit(
      tx,
      "shipment.status_changed.v1",
      { shipmentId: s.id, stage: "DEPO_KABUL", at: ev.at.toISOString() },
      { tenantId },
    );
    await audit(
      {
        actorUserId,
        tenantId,
        action: "shipment.updated",
        entity: "Shipment",
        entityId: s.id,
        meta: { received: true },
      },
      tx,
    );
  });
  // D3: tedarikçi depo hesabında mal kabul → katalogdaki Almanya stoğu hemen güncellenir
  const owner = await db().tenant.findUnique({
    where: { id: tenantId },
    select: { vendorId: true },
  });
  if (owner?.vendorId) {
    const { syncStockDe } = await import("./vendor-warehouse");
    await syncStockDe(owner.vendorId);
  }
}

/** Katalog içe aktarma (müşteri): sku, ad, ean — miktarlara dokunmaz */
export async function importCatalog(tenantId: string, csvText: string, actorUserId: string) {
  const rows = csvObjects(csvText);
  const errors: string[] = [];
  let created = 0;
  let updated = 0;
  if (rows.length > 5000) return { created, updated, errors: ["En fazla 5000 satır"] };
  const t = forTenant(db(), tenantId);
  for (const [i, r] of rows.entries()) {
    const line = i + 2;
    const sku = (r.sku ?? "").trim();
    const name = (r.ad ?? r.urunadi ?? r.name ?? "").trim();
    const ean = (r.ean ?? r.barkod ?? "").trim();
    if (!sku || sku.length > 60) {
      errors.push(`Satır ${line}: SKU eksik veya çok uzun`);
      continue;
    }
    if (!name) {
      errors.push(`Satır ${line}: ürün adı eksik (${sku})`);
      continue;
    }
    if (ean && !/^\d{8,14}$/.test(ean)) {
      errors.push(`Satır ${line}: EAN 8–14 rakam olmalı (${sku})`);
      continue;
    }
    // Ürün kartı alanları (GTİP, menşe, ağırlık, ölçü, fiyat, GPSR, kategori) — yalnız sütun varsa
    const input: ProductValues = {};
    for (const [h, f] of Object.entries(PRODUCT_CSV_HEADERS)) if (h in r) input[f] = r[h] ?? "";
    const p = normalizeProduct(input);
    const fieldErrors = Object.values(p.errors);
    if (fieldErrors.length) {
      errors.push(`Satır ${line} (${sku}): ${fieldErrors.join("; ")}`);
      continue;
    }
    const existing = await t.stockItem.findFirst({ where: { sku } });
    if (existing) {
      await t.stockItem.update({
        where: { id: existing.id },
        data: { name: name.slice(0, 200), ean: ean || null, ...p.data },
      });
      updated++;
    } else {
      await t.stockItem.create({
        data: { sku, name: name.slice(0, 200), ean: ean || null, ...p.data } as never,
      });
      created++;
    }
  }
  await audit({
    actorUserId,
    tenantId,
    action: "stock.imported",
    entity: "StockItem",
    meta: { created, updated, errors: errors.length },
  });
  return { created, updated, errors };
}

/** Ekip/partner sayım düzeltmesi (sku, miktar) — fark hareket olarak kaydedilir */
export async function importStockCounts(tenantId: string, csvText: string, actorUserId: string) {
  const rows = csvObjects(csvText);
  const errors: string[] = [];
  let adjusted = 0;
  await db().$transaction(async (tx) => {
    for (const [i, r] of rows.entries()) {
      const sku = (r.sku ?? "").trim();
      const qty = Number(r.miktar ?? r.adet ?? r.quantity);
      if (!sku || !Number.isInteger(qty) || qty < 0) {
        errors.push(`Satır ${i + 2}: geçersiz`);
        continue;
      }
      const item = await tx.stockItem.findUnique({ where: { tenantId_sku: { tenantId, sku } } });
      if (!item) {
        errors.push(`Satır ${i + 2}: bilinmeyen SKU ${sku}`);
        continue;
      }
      const delta = qty - item.quantity;
      if (delta === 0) continue;
      await tx.stockItem.update({ where: { id: item.id }, data: { quantity: qty } });
      if (delta > 0) await addToLots(tx, tenantId, sku, delta, { location: item.location });
      else await takeFromLots(tx, tenantId, sku, -delta, { includeExpired: true });
      await tx.stockMovement.create({
        data: {
          tenantId,
          sku,
          delta,
          reason: "ADJUST",
          actorUserId,
          note: `Sayım: ${item.quantity} → ${qty}`,
        },
      });
      adjusted++;
    }
    await audit(
      {
        actorUserId,
        tenantId,
        action: "stock.imported",
        entity: "StockItem",
        meta: { adjusted, errors: errors.length, kind: "count" },
      },
      tx,
    );
  });
  return { adjusted, errors };
}

/** Taşıyıcı, takip no ve tahmini varış güncellemesi (ekip). Müşteri sevkiyat sayfasında görür. */
export async function updateShipmentTransport(
  tenantId: string,
  shipmentId: string,
  input: {
    carrier?: string;
    trackingNo?: string;
    expectedAt?: string;
    cmrNo?: string;
    customsRef?: string;
    /** € metni (ör. "450,00"); boş = kaldır */
    freightCost?: string;
  },
  actorUserId: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const t = forTenant(db(), tenantId);
  const sh = await t.shipment.findFirst({ where: { id: shipmentId } });
  if (!sh) return { ok: false, reason: "Sevkiyat bulunamadı" };
  const tracking = input.trackingNo?.trim() ?? "";
  if (tracking && !/^[A-Za-z0-9-]{6,40}$/.test(tracking))
    return { ok: false, reason: "Takip no 6–40 harf/rakam olmalı" };
  const eta = input.expectedAt ? new Date(`${input.expectedAt}T12:00:00Z`) : null;
  if (eta && Number.isNaN(eta.getTime())) return { ok: false, reason: "Geçersiz tarih" };
  const cost = input.freightCost?.trim() ? parseEuroToCents(input.freightCost) : null;
  if (input.freightCost?.trim() && cost == null)
    return { ok: false, reason: "Nakliye maliyeti geçerli bir tutar olmalı (ör. 450,00)" };
  await t.shipment.update({
    where: { id: sh.id },
    data: {
      carrier: input.carrier?.trim().slice(0, 80) || null,
      trackingNo: tracking || null,
      expectedAt: eta,
      ...(input.cmrNo !== undefined ? { cmrNo: input.cmrNo.trim().slice(0, 40) || null } : {}),
      ...(input.customsRef !== undefined
        ? { customsRef: input.customsRef.trim().slice(0, 40) || null }
        : {}),
      ...(input.freightCost !== undefined ? { freightCostCents: cost } : {}),
    },
  });
  await audit({
    actorUserId,
    tenantId,
    action: "shipment.updated",
    entity: "Shipment",
    entityId: sh.id,
    meta: { transport: true },
  });
  return { ok: true };
}
