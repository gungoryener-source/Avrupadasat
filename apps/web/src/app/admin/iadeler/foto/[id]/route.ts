import { canAccessTenant } from "@avrupadasat/core/roles";
import { returnPhotoResponse } from "@/server/return-photo-route";
import { requireStaff } from "@/server/session";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireStaff("order.read");
  return returnPhotoResponse((await params).id, (t) => canAccessTenant(s.actor, t));
}
