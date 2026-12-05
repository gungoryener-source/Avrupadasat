"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { issueToken } from "@/server/auth";
import { LEAD_STAGES, LOST_REASON_CODES } from "@avrupadasat/core/sales";
import { setAppointmentStatus } from "@/server/appointments";
import { assignLead, setLeadStatus } from "@/server/leads";
import { createQuote, markQuestionAnswered, sendQuote } from "@/server/quotes";
import { requireStaff } from "@/server/session";
import { env } from "@/server/env";

const leadStatus = z.enum(LEAD_STAGES);

export async function updateLeadAction(fd: FormData) {
  const s = await requireStaff("lead.write");
  const id = z.string().min(1).parse(fd.get("id"));
  const status = leadStatus.parse(fd.get("status"));
  const notes = z
    .string()
    .max(4000)
    .parse(fd.get("notes") ?? "");
  const reasonRaw = String(fd.get("lostReason") ?? "");
  const lostReason = z.enum(LOST_REASON_CODES).safeParse(reasonRaw);
  const r = await setLeadStatus(
    id,
    {
      status,
      notes,
      lostReason: lostReason.success ? lostReason.data : null,
      lostNote: String(fd.get("lostNote") ?? "").trim() || null,
    },
    s.userId,
  );
  revalidatePath(`/admin/talepler/${id}`);
  revalidatePath("/admin/talepler");
  if (!r.ok) redirect(`/admin/talepler/${id}?hata=${encodeURIComponent(r.error)}`);
  redirect(`/admin/talepler/${id}`);
}

export async function assignLeadAction(fd: FormData) {
  const s = await requireStaff("lead.write");
  const id = z.string().min(1).parse(fd.get("id"));
  const assigneeId = String(fd.get("assigneeId") ?? "") || null;
  const r = await assignLead(id, assigneeId, s.userId);
  revalidatePath(`/admin/talepler/${id}`);
  revalidatePath("/admin/talepler");
  if (!r.ok) redirect(`/admin/talepler/${id}?hata=${encodeURIComponent(r.error)}`);
}

export async function createQuoteAction(fd: FormData) {
  const s = await requireStaff("quote.write");
  const input = z
    .object({
      leadId: z.string().min(1),
      packageCode: z.enum(["BASLANGIC", "OPERASYON", "PAZARA_GIRIS"]),
      companyForm: z.enum(["UG", "GMBH", "NONE", "VAT"]),
      pallets: z.coerce.number().int().min(0).max(10_000),
    })
    .parse(Object.fromEntries(fd));
  const vat = input.companyForm === "VAT";
  let q;
  try {
    q = await createQuote({
      ...input,
      companyForm: input.companyForm === "VAT" ? "NONE" : input.companyForm,
      vatRegistration: vat,
      actorUserId: s.userId,
    });
  } catch (e) {
    if (e instanceof RangeError)
      redirect(`/admin/talepler/${input.leadId}?hata=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/admin/teklifler/${q.id}`);
}

export type SendState = { link?: string; error?: string } | undefined;

export async function sendQuoteAction(_: SendState, fd: FormData): Promise<SendState> {
  const s = await requireStaff("quote.write");
  try {
    const token = await sendQuote(z.string().parse(fd.get("id")), s.userId);
    revalidatePath("/admin/teklifler");
    // Bağlantı yalnız bir kez, gönderen kişiye gösterilir (veritabanında yalnız hash'i var)
    return { link: `${env.appUrl}/teklif/${token}` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Gönderilemedi" };
  }
}

export async function resendInviteAction(fd: FormData) {
  await requireStaff("user.manage");
  await issueToken(z.string().parse(fd.get("userId")), "INVITE");
  revalidatePath(`/admin/musteriler/${String(fd.get("tenantId"))}`);
}

export async function markQuestionAction(fd: FormData) {
  const s = await requireStaff("quote.write");
  const id = z.string().min(1).parse(fd.get("id"));
  const quoteId = z.string().min(1).parse(fd.get("quoteId"));
  await markQuestionAnswered(id, s.userId);
  revalidatePath(`/admin/teklifler/${quoteId}`);
}

export async function setAppointmentStatusAction(fd: FormData) {
  const s = await requireStaff("lead.write");
  const id = z.string().min(1).parse(fd.get("id"));
  const status = z.enum(["REQUESTED", "CONFIRMED", "CANCELLED", "DONE"]).parse(fd.get("status"));
  await setAppointmentStatus(id, status, s.userId);
  revalidatePath("/admin/randevular");
}
