import { db } from "./db";
import { downloadable } from "./files";
import { getObject } from "./storage";

/** İade fotoğrafı yanıtı; erişim kontrolü çağıranda (`allowed`). Yalnız taraması temiz dosya. */
export async function returnPhotoResponse(id: string, allowed: (tenantId: string) => boolean) {
  const p = await db().returnPhoto.findUnique({ where: { id } });
  if (!p || !allowed(p.tenantId)) return new Response("Bulunamadı", { status: 404 });
  if (!downloadable(p.scanStatus))
    return new Response("Dosya taranıyor veya engellendi", { status: 423 });
  const data = await getObject(p.storageKey);
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": p.mime,
      "Content-Disposition": "inline",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
    },
  });
}
