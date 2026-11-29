import { canAccessTenant } from "@avrupadasat/core/roles";
import { db } from "@/server/db";
import { requireStaff } from "@/server/session";
import { getObject } from "@/server/storage";

export const runtime = "nodejs";

/** Siparişin kargo etiketi (PDF) */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireStaff("order.read");
  const { id } = await params;
  const o = await db().order.findUnique({
    where: { id },
    select: { tenantId: true, labelKey: true, externalId: true },
  });
  if (!o || !o.labelKey || !canAccessTenant(s.actor, o.tenantId))
    return new Response("Bulunamadı", { status: 404 });
  const pdf = await getObject(o.labelKey);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="etiket-${o.externalId.replace(/[^\w-]/g, "")}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
