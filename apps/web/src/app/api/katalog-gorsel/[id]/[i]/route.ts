import { STAFF_ROLES } from "@avrupadasat/core/roles";
import { readCatalogImage } from "@/server/catalog";
import { currentSession } from "@/server/session";

export const runtime = "nodejs";

/**
 * Katalog görseli. Yayındaki ürünün görseli herkese açıktır (vitrin, Shop) ve önbelleğe alınır;
 * taslak/onay bekleyen ürününki yalnız sahibi tedarikçiye ve ekibe gösterilir.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string; i: string }> },
) {
  const { id, i } = await params;
  const index = Number(i);
  if (!Number.isInteger(index) || index < 0 || index > 20)
    return new Response("Bulunamadı", { status: 404 });
  const s = await currentSession();
  const viewer = {
    vendorId: s?.twoFactorPassed ? s.vendorId : null,
    staff: !!(s?.twoFactorPassed && s.actor && STAFF_ROLES.includes(s.actor.role)),
  };
  const img = await readCatalogImage(id, index, viewer);
  if (!img) return new Response("Bulunamadı", { status: 404 });
  return new Response(new Uint8Array(img.data), {
    headers: {
      "Content-Type": img.type,
      "Content-Length": String(img.data.length),
      "Cache-Control": img.isPublic ? "public, max-age=3600" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
