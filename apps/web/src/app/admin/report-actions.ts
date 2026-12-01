"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ensureDraft, saveReport, sendReport } from "@/server/eligibility";
import { env } from "@/server/env";
import { requireStaff } from "@/server/session";

const eurToCents = (v: FormDataEntryValue | null) => {
  const n = Number(
    String(v ?? "0")
      .replace(/\./g, "")
      .replace(",", "."),
  );
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0;
};
const int = (v: FormDataEntryValue | null) => {
  const n = Number.parseInt(String(v ?? "0"), 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};
const on = (fd: FormData, k: string) => fd.get(k) === "on";

/** Düzenleme formu → core/eligibility reportContent biçimi (doğrulama saveReport'ta) */
function contentFromForm(fd: FormData) {
  const rate = String(fd.get("dutyRatePct") ?? "").trim();
  const channels = (["amazon", "ebay", "webshop", "b2b"] as const)
    .filter((c) => on(fd, `ch_${c}`))
    .map((code) => ({ code, reason: String(fd.get(`chr_${code}`) ?? "").slice(0, 300) }));
  return {
    answers: {
      category: String(fd.get("category")),
      electric: on(fd, "electric"),
      battery: on(fd, "battery"),
      foodContact: on(fd, "foodContact"),
      buyers: String(fd.get("buyers")),
      stockInGermany: on(fd, "stockInGermany"),
    },
    checklist: [],
    customs: {
      goodsValueCents: eurToCents(fd.get("goodsValue")),
      freightCents: eurToCents(fd.get("freight")),
      dutyRatePct: rate === "" ? null : Number(rate.replace(",", ".")),
      reducedVat: on(fd, "reducedVat"),
    },
    companyModel: String(fd.get("companyModel")),
    companyReason: String(fd.get("companyReason") ?? "").trim(),
    channels,
    cost: {
      pallets: int(fd.get("pallets")),
      ordersPerMonth: int(fd.get("ordersPerMonth")),
      skus: int(fd.get("skus")),
      marketplace: on(fd, "marketplace"),
      customerService: on(fd, "customerService"),
      accounting: on(fd, "accounting"),
    },
    summary: String(fd.get("summary") ?? "").trim(),
  };
}

export async function openReportAction(fd: FormData) {
  const s = await requireStaff("lead.write");
  const leadId = z.string().min(1).parse(fd.get("leadId"));
  await ensureDraft(leadId, s.userId);
  redirect(`/admin/talepler/${leadId}/rapor`);
}

export async function saveReportAction(fd: FormData) {
  const s = await requireStaff("lead.write");
  const leadId = z.string().min(1).parse(fd.get("leadId"));
  const id = z.string().min(1).parse(fd.get("id"));
  const r = await saveReport(id, contentFromForm(fd), s.userId);
  revalidatePath(`/admin/talepler/${leadId}/rapor`);
  redirect(
    `/admin/talepler/${leadId}/rapor?${r.ok ? "kaydedildi=1" : `hata=${encodeURIComponent(r.error)}`}`,
  );
}

export type SendReportState = { link?: string; error?: string } | undefined;

export async function sendReportAction(_: SendReportState, fd: FormData): Promise<SendReportState> {
  const s = await requireStaff("lead.write");
  const id = z.string().min(1).parse(fd.get("id"));
  const leadId = z.string().min(1).parse(fd.get("leadId"));
  const r = await sendReport(id, s.userId);
  // Düzenleme sayfası yenilenmez: tek seferlik bağlantı bu bileşende gösterilir
  revalidatePath(`/admin/talepler/${leadId}`);
  return r.ok ? { link: `${env.appUrl}/rapor/${r.token}` } : { error: r.error };
}
