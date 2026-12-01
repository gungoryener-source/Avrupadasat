"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { canAccessTenant } from "@avrupadasat/core/roles";
import { registrationSteps } from "@avrupadasat/core/events";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { missingDocs } from "@/server/documents";
import { normalizeLotNo, parseExpiry } from "@avrupadasat/core/lots";
import { assignReceiveLocations, markArrived } from "@/server/receiving";
import { updateRegistrationStep } from "@/server/registration";
import { requireStaff } from "@/server/session";
import {
  advanceStage,
  importStockCounts,
  receiveLotGaps,
  receiveShipment,
  type ReceiveCount,
  updateShipmentTransport,
} from "@/server/shipments";

async function scoped(permission: Parameters<typeof requireStaff>[0], tenantId: string) {
  const s = await requireStaff(permission);
  if (!canAccessTenant(s.actor, tenantId)) redirect("/admin?hata=yetki");
  return s;
}

type RegistrationFormState =
  { ok?: string; error?: string; fieldErrors?: Record<string, string> } | undefined;

/** Kayıt adımı: "Tamam" yapılırken resmî değer zorunlu, şirket kaydına aynı işlemde yazılır */
export async function updateRegistrationAction(
  _: RegistrationFormState,
  fd: FormData,
): Promise<RegistrationFormState> {
  const input = z
    .object({
      tenantId: z.string().min(1),
      step: z.enum(registrationSteps),
      status: z.enum(["BEKLIYOR", "SURUYOR", "TAMAM", "SORUN"]),
      note: z.string().max(500).optional().default(""),
    })
    .parse({
      tenantId: fd.get("tenantId"),
      step: fd.get("step"),
      status: fd.get("status"),
      note: fd.get("note") ?? "",
    });
  const s = await scoped("tenant.manage", input.tenantId);
  const values: Record<string, string> = {};
  for (const [k, v] of fd.entries())
    if (k.startsWith("v_") && typeof v === "string") values[k.slice(2)] = v;
  const opt = (k: string) => (fd.has(k) ? String(fd.get(k) ?? "") : undefined);
  const r = await updateRegistrationStep(s.actor, {
    ...input,
    values,
    dueAt: opt("dueAt"),
    assigneeId: opt("assigneeId"),
    documentId: opt("documentId"),
    // Onay kutusu formda varsa (detaylar açık) değeri okunur
    notRequired: fd.has("notRequiredField") ? fd.get("notRequired") === "on" : undefined,
  });
  if (!r.ok) return { error: r.error, fieldErrors: r.fieldErrors };
  revalidatePath(`/admin/musteriler/${input.tenantId}`);
  return { ok: "Kaydedildi" };
}

export async function updateTenantStatusAction(fd: FormData) {
  const input = z
    .object({
      tenantId: z.string().min(1),
      status: z.enum(["ONBOARDING", "ACTIVE", "PAUSED", "CLOSED"]),
    })
    .parse(Object.fromEntries(fd));
  const s = await scoped("tenant.manage", input.tenantId);
  await db().tenant.update({ where: { id: input.tenantId }, data: { status: input.status } });
  await audit({
    actorUserId: s.userId,
    tenantId: input.tenantId,
    action: "tenant.updated",
    entity: "Tenant",
    entityId: input.tenantId,
    meta: { status: input.status },
  });
  revalidatePath(`/admin/musteriler/${input.tenantId}`);
}

export async function advanceStageAction(fd: FormData) {
  const input = z
    .object({
      tenantId: z.string().min(1),
      shipmentId: z.string().min(1),
      stage: z.enum(["FABRIKA", "TR_CIKIS", "AB_GIRIS", "GUMRUK"]),
      note: z.string().max(300).optional().default(""),
    })
    .parse(Object.fromEntries(fd));
  const s = await scoped("shipment.write", input.tenantId);
  // Belgesi eksik sevkiyat ileri aşamaya geçirilirken açık onay istenir
  if (input.stage !== "FABRIKA" && fd.get("force") !== "on") {
    const docs = await db().document.findMany({
      where: { tenantId: input.tenantId, shipmentId: input.shipmentId, internal: false },
      select: { kind: true },
    });
    if (missingDocs(docs.map((d) => d.kind)).length)
      redirect(`/admin/sevkiyatlar/${input.shipmentId}?uyari=belge#asama`);
  }
  await advanceStage(input.tenantId, input.shipmentId, input.stage, input.note || null, s.userId);
  revalidatePath(`/admin/sevkiyatlar/${input.shipmentId}`);
}

/** Sevkiyat depoya ulaştı (mal kabul süresi bu andan ölçülür; ilk okutma da aynı işi yapar) */
export async function arrivedAction(fd: FormData) {
  const i = z
    .object({ tenantId: z.string(), shipmentId: z.string() })
    .parse(Object.fromEntries(fd));
  await scoped("shipment.write", i.tenantId);
  await markArrived(i.shipmentId, i.tenantId);
  revalidatePath(`/admin/sevkiyatlar/${i.shipmentId}`);
}

export async function receiveAction(fd: FormData) {
  const tenantId = z.string().min(1).parse(fd.get("tenantId"));
  const shipmentId = z.string().min(1).parse(fd.get("shipmentId"));
  const s = await scoped("shipment.write", tenantId);
  const counts: ReceiveCount[] = [];
  const back = (msg: string) =>
    redirect(`/admin/sevkiyatlar/${shipmentId}?hata=${encodeURIComponent(msg)}`);
  for (const [k, v] of fd.entries()) {
    if (typeof k === "string" && k.startsWith("r:")) {
      const sku = k.slice(2);
      const lotNo = normalizeLotNo(String(fd.get(`n:${sku}`) ?? ""));
      const expiresAt = parseExpiry(String(fd.get(`e:${sku}`) ?? ""));
      if (lotNo === undefined) back(`${sku}: geçersiz parti no`);
      if (expiresAt === undefined) back(`${sku}: geçersiz SKT`);
      counts.push({
        sku,
        receivedQty: Math.max(0, Math.trunc(Number(v))),
        damagedQty: Math.max(0, Math.trunc(Number(fd.get(`d:${sku}`) ?? 0))),
        lotNo: lotNo ?? null,
        expiresAt: expiresAt ?? null,
      });
    }
  }
  const gaps = await receiveLotGaps(tenantId, shipmentId, counts);
  if (gaps.length) back(`Parti no ve SKT zorunlu: ${gaps.join(", ")}`);
  // Raf ataması zorunlu (sağlam kabul edilen her ürün için)
  const provided: Record<string, string> = {};
  for (const c of counts) provided[c.sku] = String(fd.get(`l:${c.sku}`) ?? "");
  const loc = await assignReceiveLocations(
    s.actor,
    tenantId,
    counts.filter((c) => c.receivedQty - c.damagedQty > 0).map((c) => c.sku),
    provided,
  );
  if (!loc.ok) back(loc.error);
  await receiveShipment(tenantId, shipmentId, counts, s.userId);
  revalidatePath(`/admin/sevkiyatlar/${shipmentId}`);
}

export async function stockCountAction(fd: FormData) {
  const tenantId = z.string().min(1).parse(fd.get("tenantId"));
  const s = await scoped("stock.write", tenantId);
  const f = fd.get("file");
  const text =
    f instanceof File && f.size > 0 && f.size < 2 * 1024 * 1024
      ? await f.text()
      : String(fd.get("csv") ?? "");
  await importStockCounts(tenantId, text, s.userId);
  revalidatePath(`/admin/musteriler/${tenantId}`);
}

export async function palletsAction(fd: FormData) {
  const input = z
    .object({ tenantId: z.string().min(1), pallets: z.coerce.number().int().min(0).max(10_000) })
    .parse(Object.fromEntries(fd));
  const s = await scoped("stock.write", input.tenantId);
  await db().tenant.update({
    where: { id: input.tenantId },
    data: { palletsInUse: input.pallets },
  });
  await audit({
    actorUserId: s.userId,
    tenantId: input.tenantId,
    action: "tenant.updated",
    entity: "Tenant",
    entityId: input.tenantId,
    meta: { palletsInUse: input.pallets },
  });
  revalidatePath(`/admin/musteriler/${input.tenantId}`);
}

export async function transportAction(fd: FormData) {
  const input = z
    .object({
      tenantId: z.string().min(1),
      shipmentId: z.string().min(1),
      carrier: z.string().max(80).optional(),
      trackingNo: z.string().max(40).optional(),
      expectedAt: z.string().max(10).optional(),
      cmrNo: z.string().max(40).optional(),
      customsRef: z.string().max(40).optional(),
      freightCost: z.string().max(20).optional(),
    })
    .parse(Object.fromEntries(fd));
  const s = await scoped("shipment.write", input.tenantId);
  const r = await updateShipmentTransport(input.tenantId, input.shipmentId, input, s.userId);
  revalidatePath(`/admin/sevkiyatlar/${input.shipmentId}`);
  redirect(
    `/admin/sevkiyatlar/${input.shipmentId}?${r.ok ? "sonuc=tasima" : `hata=${encodeURIComponent(r.reason)}`}`,
  );
}
