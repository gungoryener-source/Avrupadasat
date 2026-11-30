import { returnPhotoResponse } from "@/server/return-photo-route";
import { requireClient } from "@/server/session";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireClient("order.read");
  return returnPhotoResponse((await params).id, (t) => t === s.actor.tenantId);
}
