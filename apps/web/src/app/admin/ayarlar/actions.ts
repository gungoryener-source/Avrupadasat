"use server";
import { requeueOutbox } from "@avrupadasat/outbox";
import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { runOutbox } from "@/server/outbox";
import { requireStaff } from "@/server/session";

/** Kalıcı hatalı olayları (tümü veya tek) yeniden kuyruğa alır ve hemen bir kez işler */
export async function retryOutboxAction(fd: FormData) {
  const s = await requireStaff("tenant.manage");
  const id = fd.get("id")?.toString() || undefined;
  const n = await requeueOutbox(db(), id ? [id] : undefined);
  await audit({
    actorUserId: s.actor.userId,
    action: "outbox.requeued",
    entity: "OutboxEvent",
    entityId: id ?? null,
    meta: { count: n },
  });
  await runOutbox();
  revalidatePath("/admin/ayarlar");
}

/** Bekleyen olayları şimdi işler (beklemedeki yeniden denemeler hariç) */
export async function drainOutboxAction() {
  await requireStaff("tenant.manage");
  await runOutbox();
  revalidatePath("/admin/ayarlar");
}
