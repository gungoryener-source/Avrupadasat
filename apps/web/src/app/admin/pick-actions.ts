"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { canAccessTenant } from "@avrupadasat/core/roles";
import { packOrder } from "@/server/orders";
import { requireStaff } from "@/server/session";

export async function pickPackAction(fd: FormData) {
  const s = await requireStaff("order.write");
  const i = z.object({ orderId: z.string(), tenantId: z.string() }).parse(Object.fromEntries(fd));
  if (!canAccessTenant(s.actor, i.tenantId)) redirect("/admin?hata=yetki");
  const r = await packOrder(i.tenantId, i.orderId, 1, s.userId);
  revalidatePath("/admin/siparisler");
  redirect(
    r.ok
      ? "/admin/okut?islem=toplama&sonuc=paket"
      : `/admin/okut?islem=toplama&hata=${encodeURIComponent(r.reason)}`,
  );
}
