"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { forTenant } from "@avrupadasat/db";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { requireClient } from "@/server/session";

/** Kanal stok senkronu ayarı: aç/kapat ve güvenlik tamponu (firma sahibi/yöneticisi) */
export async function channelSettingsAction(fd: FormData) {
  const s = await requireClient("order.create");
  const channel = z.enum(["AMAZON", "EBAY", "WEBSHOP"]).parse(fd.get("channel"));
  const buffer = z.coerce
    .number()
    .int()
    .min(0)
    .max(1000)
    .parse(fd.get("stockBufferUnits") ?? 0);
  const enabled = fd.get("stockSyncEnabled") === "on";
  const t = forTenant(db(), s.actor.tenantId);
  const conn = await t.marketplaceConnection.findFirst({ where: { channel } });
  if (!conn) return;
  await t.marketplaceConnection.update({
    where: { id: conn.id },
    data: {
      stockSyncEnabled: enabled,
      stockBufferUnits: buffer,
      // Ayar değişince sonraki çalıştırmada tamamı yeniden gönderilir
      lastFullStockPushAt: null,
    },
  });
  await audit({
    actorUserId: s.userId,
    tenantId: s.actor.tenantId,
    action: "marketplace.settings_changed",
    entity: "MarketplaceConnection",
    entityId: conn.id,
    meta: { channel, enabled, buffer },
  });
  revalidatePath("/panel/pazaryerleri");
}
