import { CLIENT_ROLES } from "@avrupadasat/core/roles";
import { storeEnabled } from "@avrupadasat/core/shop";
import { showcase } from "@/server/catalog-seller";
import { currentSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Ana sayfa ve /dropshipping vitrini (istemci tarafından yüklenir; sayfalar statik kalır) */
export async function GET() {
  const s = await currentSession().catch(() => null);
  const seller = !!(s?.twoFactorPassed && s.actor && CLIENT_ROLES.includes(s.actor.role));
  const data = await showcase({ seller, shopOpen: storeEnabled() });
  return Response.json(
    { ...data, seller },
    { headers: { "Cache-Control": seller ? "private, no-store" : "private, max-age=120" } },
  );
}
