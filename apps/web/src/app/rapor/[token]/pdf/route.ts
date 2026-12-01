import { viewReport } from "@avrupadasat/core/eligibility";
import { contentOf, reportByToken } from "@/server/eligibility";
import { reportPdf } from "@/server/report-pdf";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = await reportByToken(token);
  if (!r) return new Response("Bulunamadı", { status: 404 });
  const pdf = await reportPdf(viewReport(contentOf(r)), {
    companyName: r.lead.companyName,
    version: r.version,
    date: r.sentAt ?? r.updatedAt,
    validUntil: r.tokenExpiresAt,
    draft: false,
  });
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="avrupa-uygunluk-raporu.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
