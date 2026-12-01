import { leadSubmittedV1 } from "@avrupadasat/core/events";
import {
  isClosed,
  LEAD_STAGE_LABEL,
  reportDueAt,
  validateTransition,
  type LostReason,
} from "@avrupadasat/core/sales";
import type { LeadStatus, Prisma } from "@avrupadasat/db";
import type { z } from "zod";
import { audit } from "./audit";
import { db } from "./db";
import { emit } from "./outbox";
import { notifyUsers } from "./notifications";
import { hit } from "./rate-limit";
import { sha256 } from "./tokens";

export type LeadInput = z.input<typeof leadSubmittedV1>;

export type SubmitLeadResult =
  | { ok: true; leadId: string }
  | { ok: false; reason: "invalid"; fieldErrors: Record<string, string> }
  | { ok: false; reason: "rate_limited" };

const FIELD_MSG: Record<string, string> = {
  companyName: "Firma adını yazın",
  email: "Geçerli bir e-posta yazın",
  phone: "Geçerli bir telefon yazın",
  category: "Ürün kategorisi seçin",
  consentKvkk: "KVKK aydınlatma metnini onaylayın",
};

export async function submitLead(input: unknown, ip: string | null): Promise<SubmitLeadResult> {
  const parsed = leadSubmittedV1.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      fieldErrors[key] ??= FIELD_MSG[key] ?? "Geçersiz değer";
    }
    return { ok: false, reason: "invalid", fieldErrors };
  }
  if (!(await hit(`lead:ip:${ip ?? "?"}`, 5, 3600))) return { ok: false, reason: "rate_limited" };

  const p = parsed.data;
  const email = p.email.toLowerCase();
  // Aynı e-posta ile aynı gün tekrar gönderim tek olay üretir
  const idem = `lead:${sha256(`${email}:${new Date().toISOString().slice(0, 10)}`)}`;
  const now = new Date();
  const lead = await db().$transaction(async (tx) => {
    const created = await tx.lead.create({
      data: {
        createdAt: now,
        stageChangedAt: now,
        reportDueAt: reportDueAt(now),
        stageChanges: { create: { toStatus: "NEW", at: now } },
        companyName: p.companyName,
        email,
        phone: p.phone,
        category: p.category,
        consentKvkk: p.consentKvkk,
        marketingConsent: p.marketingConsent,
        attribution: p.attribution as Prisma.InputJsonValue,
        profile: (p.profile ?? {}) as Prisma.InputJsonValue,
      },
    });
    const dup = await tx.outboxEvent.findUnique({ where: { idempotencyKey: idem } });
    if (!dup) await emit(tx, "lead.submitted.v1", { ...p, email }, { idempotencyKey: idem });
    await audit(
      {
        action: "lead.created",
        entity: "Lead",
        entityId: created.id,
        meta: { category: p.category },
        ip,
      },
      tx,
    );
    return created;
  });
  return { ok: true, leadId: lead.id };
}

export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = LEAD_STAGE_LABEL;

type Tx = Prisma.TransactionClient;

/**
 * Aşama değişimini tek yerden yazar: aşama zamanı, kapanış, geçmiş kaydı, audit.
 * Aynı aşamaya "geçiş" kayıt üretmez. Teklif/onay akışları da bunu kullanır.
 */
export async function moveLead(
  tx: Tx,
  leadId: string,
  to: LeadStatus,
  actorUserId: string | null,
  extra: { lostReason?: string | null; lostNote?: string | null } = {},
): Promise<boolean> {
  const cur = await tx.lead.findUniqueOrThrow({ where: { id: leadId }, select: { status: true } });
  if (cur.status === to) return false;
  const now = new Date();
  await tx.lead.update({
    where: { id: leadId },
    data: {
      status: to,
      stageChangedAt: now,
      closedAt: isClosed(to) ? now : null,
      // Kapanan talebe takip e-postası gitmez
      ...(isClosed(to) ? { followUpStoppedAt: now } : {}),
      lostReason: to === "LOST" ? (extra.lostReason ?? null) : null,
      lostNote: to === "LOST" ? (extra.lostNote?.slice(0, 1000) ?? null) : null,
    },
  });
  await tx.leadStageChange.create({
    data: { leadId, fromStatus: cur.status, toStatus: to, actorUserId, at: now },
  });
  await audit(
    {
      actorUserId: actorUserId ?? undefined,
      action: "lead.status_changed",
      entity: "Lead",
      entityId: leadId,
      meta: { from: cur.status, to, ...(to === "LOST" ? { reason: extra.lostReason } : {}) },
    },
    tx,
  );
  return true;
}

export type LeadUpdate = {
  status: LeadStatus;
  notes?: string;
  lostReason?: LostReason | null;
  lostNote?: string | null;
};

export async function setLeadStatus(
  leadId: string,
  input: LeadUpdate,
  actorUserId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const v = validateTransition(input.status, input.lostReason);
  if (!v.ok) return v;
  await db().$transaction(async (tx) => {
    await moveLead(tx, leadId, input.status, actorUserId, {
      lostReason: input.lostReason,
      lostNote: input.lostNote,
    });
    if (input.notes !== undefined)
      await tx.lead.update({ where: { id: leadId }, data: { notes: input.notes } });
  });
  return { ok: true };
}

/** Sorumlu atama: yalnız lead.write yetkili ekip kullanıcısına */
export async function assignLead(
  leadId: string,
  assigneeId: string | null,
  actorUserId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (assigneeId) {
    const u = await db().user.findUnique({ where: { id: assigneeId } });
    if (!u?.staffRole || u.disabledAt)
      return { ok: false, error: "Sorumlu aktif bir ekip üyesi olmalı" };
  }
  await db().$transaction(async (tx) => {
    await tx.lead.update({ where: { id: leadId }, data: { assigneeId } });
    await audit(
      {
        actorUserId,
        action: "lead.assigned",
        entity: "Lead",
        entityId: leadId,
        meta: { assigneeId },
      },
      tx,
    );
  });
  if (assigneeId && assigneeId !== actorUserId) {
    const lead = await db().lead.findUnique({ where: { id: leadId } });
    await notifyUsers([assigneeId], {
      type: "lead",
      title: `Size talep atandı: ${lead?.companyName ?? ""}`,
      href: `/admin/talepler/${leadId}`,
    });
  }
  return { ok: true };
}
