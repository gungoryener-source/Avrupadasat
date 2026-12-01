import { viewReport } from "@avrupadasat/core/eligibility";
import { db } from "@/server/db";
import { contentOf } from "@/server/eligibility";
import { reportPdf } from "@/server/report-pdf";
import { requireStaff } from "@/server/session";

export const runtime = "nodejs";

/** Ekip önizlemesi: son sürüm (taslaksa "TASLAK" damgalı) */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireStaff("lead.read");
  const { id } = await params;
  const v = Number(new URL(req.url).searchParams.get("surum") ?? "") || undefined;
  const r = await db().eligibilityReport.findFirst({
    where: { leadId: id, ...(v ? { version: v } : {}) },
    orderBy: { version: "desc" },
    include: { lead: { select: { companyName: true } } },
  });
  if (!r) return new Response("Bulunamadı", { status: 404 });
  const pdf = await reportPdf(viewReport(contentOf(r)), {
    companyName: r.lead.companyName,
    version: r.version,
    date: r.sentAt ?? r.updatedAt,
    validUntil: r.tokenExpiresAt,
    draft: r.status === "DRAFT",
  });
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="uygunluk-raporu-v${r.version}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
