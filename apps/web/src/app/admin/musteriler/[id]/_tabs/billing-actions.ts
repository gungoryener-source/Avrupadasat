"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canAccessTenant } from "@avrupadasat/core/roles";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { requireStaff } from "@/server/session";

/** Firmanın fatura KDV türü ve yurt içi oranı (finans; yalnız sonraki faturalara uygulanır) */
export async function vatSettingsAction(fd: FormData) {
  const s = await requireStaff("invoice.write");
  const i = z
    .object({
      tenantId: z.string().min(1),
      vatMode: z.enum(["DOMESTIC", "EU_REVERSE_CHARGE", "NON_EU_NOT_TAXABLE"]),
      vatRatePct: z.coerce.number().int().min(0).max(25),
    })
    .parse(Object.fromEntries(fd));
  if (!canAccessTenant(s.actor, i.tenantId)) throw new Error("Yetki yok");
  const before = await db().tenant.findUniqueOrThrow({
    where: { id: i.tenantId },
    select: { vatMode: true, vatRatePct: true },
  });
  await db().tenant.update({
    where: { id: i.tenantId },
    data: { vatMode: i.vatMode, vatRatePct: i.vatRatePct },
  });
  await audit({
    actorUserId: s.userId,
    tenantId: i.tenantId,
    action: "tenant.updated",
    entity: "Tenant",
    entityId: i.tenantId,
    meta: { before, after: { vatMode: i.vatMode, vatRatePct: i.vatRatePct } },
  });
  revalidatePath(`/admin/musteriler/${i.tenantId}`);
}
