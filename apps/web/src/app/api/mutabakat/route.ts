import { can, CLIENT_ROLES, STAFF_ROLES } from "@avrupadasat/core/roles";
import { reconciliation, reconciliationCsv } from "@/server/catalog-seller";
import { currentSession } from "@/server/session";

export const runtime = "nodejs";

/** Mutabakat CSV: tedarikçi kendi satırlarını, firma kendi satırlarını, ekip tümünü indirir */
export async function GET(req: Request) {
  const s = await currentSession();
  if (!s?.twoFactorPassed) return new Response("Oturum gerekli", { status: 401 });
  const ym = new URL(req.url).searchParams.get("ay") ?? "";
  if (!/^\d{4}-\d{2}$/.test(ym)) return new Response("Geçersiz ay", { status: 400 });
  let scope: { vendorId?: string; tenantId?: string } | null = null;
  if (s.actor && STAFF_ROLES.includes(s.actor.role) && can(s.actor.role, "vendor.manage"))
    scope = {};
  else if (s.actor && CLIENT_ROLES.includes(s.actor.role) && s.actor.tenantId)
    scope = { tenantId: s.actor.tenantId };
  else if (!s.actor && s.vendorId) scope = { vendorId: s.vendorId };
  if (!scope) return new Response("Yetki yok", { status: 403 });
  const csv = reconciliationCsv(ym, await reconciliation(ym, scope));
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="dropship-mutabakat-${ym}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
