import { quoteScope } from "@avrupadasat/core/contract";
import { packages } from "@avrupadasat/core/pricing";
import type { Contract, Lead, Quote } from "@avrupadasat/db";
import { legalDoc } from "./legal-docs";
import { quotePdf } from "./pdf";
import { linesOf } from "./quotes";

export async function renderQuotePdf(
  q: Quote & { lead: Lead | null; contract?: Contract | null },
): Promise<Response> {
  const bytes = await quotePdf({
    number: q.number,
    companyName: q.lead?.companyName ?? "",
    email: q.lead?.email ?? "",
    createdAt: q.createdAt,
    validUntil: q.validUntil,
    packageName: packages[q.packageCode].name,
    lines: linesOf(q),
    oneTimeCents: q.oneTimeCents,
    monthlyCents: q.monthlyCents,
    priceListVersion: q.priceListVersion,
    acceptedAt: q.acceptedAt,
    acceptedByName: q.acceptedByName,
    scope: quoteScope(q.packageCode, q.companyForm),
    // Onaylanmış teklifte kabul edilen sürüm, değilse güncel sürüm
    termsVersion: q.contract?.termsVersion ?? legalDoc("hizmet-sartlari").version,
    avvVersion: q.contract?.avvVersion ?? legalDoc("avv").version,
    revision: q.revision,
  });
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="teklif-${q.number}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
