/**
 * Görüşme randevusu talepleri (Faz 6d). Takvim entegrasyonu yok: talep kaydedilir, ekip
 * onaylar; talep edene .ics dosyası ve onay e-postası verilir. Aynı e-postalı talep varsa
 * randevu ona bağlanır ve takip e-postaları durur.
 */
import {
  appointmentInput,
  berlinToUtc,
  buildIcs,
  validDay,
  type AppointmentInput,
} from "@avrupadasat/core/appointment";
import { brand } from "@avrupadasat/core/brand.config";
import type { AppointmentStatus, Prisma } from "@avrupadasat/db";
import { audit } from "./audit";
import { db } from "./db";
import { stopFollowUp } from "./followups";
import { notifyStaff, notifyUsers } from "./notifications";
import { emit } from "./outbox";
import { hit } from "./rate-limit";

export type AppointmentResult =
  | { ok: true; id: string; ics: string }
  | { ok: false; reason: "invalid"; fieldErrors: Record<string, string> }
  | { ok: false; reason: "rate_limited" };

const FIELD_MSG: Record<string, string> = {
  name: "Adınızı ve soyadınızı yazın",
  company: "Firma adını yazın",
  email: "Geçerli bir e-posta yazın",
  phone: "Geçerli bir telefon yazın",
  preferredOn: "Hafta içi bir gün seçin (yarından itibaren 30 gün içinde)",
  slot: "Bir saat seçin",
  consentKvkk: "KVKK aydınlatma metnini onaylayın",
};

export function appointmentIcs(a: {
  id: string;
  preferredOn: string;
  slot: string;
  company: string;
}): string {
  return buildIcs({
    uid: `${a.id}@${brand.domain}`,
    start: berlinToUtc(a.preferredOn, a.slot),
    summary: `${brand.name} ön görüşme (talep edildi)`,
    description: `${a.company} için ücretsiz ön görüşme. Saat ekibimizin onayıyla kesinleşir; değişiklik olursa e-postayla bildiririz.`,
    organizerName: brand.name,
  });
}

export async function requestAppointment(
  raw: unknown,
  attribution: Record<string, string>,
  ip: string | null,
): Promise<AppointmentResult> {
  const parsed = appointmentInput.safeParse(raw);
  const fieldErrors: Record<string, string> = {};
  if (!parsed.success)
    for (const i of parsed.error.issues) {
      const k = String(i.path[0] ?? "form");
      fieldErrors[k] ??= FIELD_MSG[k] ?? "Geçersiz değer";
    }
  else if (!validDay(parsed.data.preferredOn)) fieldErrors.preferredOn = FIELD_MSG.preferredOn!;
  if (!parsed.success || Object.keys(fieldErrors).length)
    return { ok: false, reason: "invalid", fieldErrors };
  if (!(await hit(`appt:ip:${ip ?? "?"}`, 5, 3600))) return { ok: false, reason: "rate_limited" };
  const p: AppointmentInput = parsed.data;
  const email = p.email.toLowerCase();
  const lead = await db().lead.findFirst({ where: { email }, orderBy: { createdAt: "desc" } });
  const a = await db().$transaction(async (tx) => {
    const created = await tx.appointment.create({
      data: {
        leadId: lead?.id ?? null,
        name: p.name,
        company: p.company,
        email,
        phone: p.phone,
        preferredOn: new Date(`${p.preferredOn}T00:00:00Z`),
        slot: p.slot,
        topic: p.topic || null,
        consentKvkk: true,
        attribution: attribution as Prisma.InputJsonValue,
      },
    });
    if (lead) await stopFollowUp(tx, lead.id);
    await emit(tx, "appointment.requested.v1", {
      appointmentId: created.id,
      email,
      name: p.name,
      company: p.company,
      preferredOn: p.preferredOn,
      slot: p.slot,
    });
    await audit(
      { action: "appointment.requested", entity: "Appointment", entityId: created.id, ip },
      tx,
    );
    return created;
  });
  const n = {
    type: "lead",
    title: `Görüşme talebi: ${p.company} · ${p.preferredOn} ${p.slot}`,
    href: "/admin/randevular",
    email: true,
  };
  if (lead?.assigneeId) await notifyUsers([lead.assigneeId], n);
  else await notifyStaff("lead.write", n);
  return {
    ok: true,
    id: a.id,
    ics: appointmentIcs({ id: a.id, preferredOn: p.preferredOn, slot: p.slot, company: p.company }),
  };
}

export async function setAppointmentStatus(
  id: string,
  status: AppointmentStatus,
  actorUserId: string,
) {
  await db().$transaction(async (tx) => {
    await tx.appointment.update({ where: { id }, data: { status, handledById: actorUserId } });
    await audit(
      {
        actorUserId,
        action: "appointment.status_changed",
        entity: "Appointment",
        entityId: id,
        meta: { status },
      },
      tx,
    );
  });
}
