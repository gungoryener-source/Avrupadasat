import { can, canAccessTenant } from "@avrupadasat/core/roles";
import { db } from "@/server/db";
import { invoiceDocument } from "@/server/invoice-doc";
import { currentSession } from "@/server/session";

export const runtime = "nodejs";

/**
 * Fatura PDF'i (e-fatura XML'i gömülü). ?format=xml yalnız Factur-X XML'ini verir.
 * Müşteri kendi faturasını, finans ekibi tüm faturaları indirir.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await currentSession();
  if (!s?.actor || !s.twoFactorPassed || !can(s.actor.role, "invoice.read"))
    return new Response("Yetkisiz", { status: 401 });
  const { id } = await params;
  const inv = await db().invoice.findUnique({ where: { id }, include: { tenant: true } });
  if (!inv || !canAccessTenant(s.actor, inv.tenantId) || !inv.number || !inv.issuedAt)
    return new Response("Bulunamadı", { status: 404 });
  const { pdf, xml } = await invoiceDocument(inv);
  const xmlWanted = new URL(req.url).searchParams.get("format") === "xml";
  return new Response(xmlWanted ? xml : Buffer.from(pdf), {
    headers: {
      "Content-Type": xmlWanted ? "application/xml; charset=utf-8" : "application/pdf",
      "Content-Disposition": `${xmlWanted ? "attachment" : "inline"}; filename="${inv.number}.${xmlWanted ? "xml" : "pdf"}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
