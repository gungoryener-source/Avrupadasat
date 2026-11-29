import { canAccessTenant } from "@avrupadasat/core/roles";
import { canSeeDocument } from "@/server/documents";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { downloadable, verifyDownload } from "@/server/files";
import { clientIp, currentSession } from "@/server/session";
import { getObject } from "@/server/storage";

export const runtime = "nodejs";

/**
 * Belge indirme: (1) süreli HMAC imza, (2) geçerli oturum + 2FA, (3) firma erişim kontrolü.
 * Varsayılan "attachment"; PDF/PNG/JPG için ?gor=1 ile sandbox'lı önizleme. MIME tespit edilen türdür.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(req.url);
  const s = await currentSession();
  if (!s?.actor || !s.twoFactorPassed) return new Response("Oturum gerekli", { status: 401 });
  if (!verifyDownload(id, s.userId, url.searchParams.get("e"), url.searchParams.get("s"))) {
    return new Response("Bağlantının süresi dolmuş; sayfayı yenileyin", { status: 403 });
  }
  const doc = await db().document.findUnique({ where: { id } });
  if (
    !doc ||
    !canAccessTenant(s.actor, doc.tenantId) ||
    (!s.actor.tenantId && !canSeeDocument(s.actor, doc))
  )
    return new Response("Bulunamadı", { status: 404 });
  // İç belge: müşteri rolleri hiçbir koşulda indiremez
  if (doc.internal && s.actor.tenantId) return new Response("Bulunamadı", { status: 404 });
  if (doc.scanStatus === "infected") return new Response("Engellendi", { status: 403 });
  // Karantina: virüs taraması bitmeden dosya verilmez
  if (!downloadable(doc.scanStatus))
    return new Response("Dosya virüs taramasında; tarama bitince indirilebilir.", { status: 423 });
  const data = await getObject(doc.storageKey);
  // Önizleme yalnız PDF ve görsellerde; diğerleri her zaman indirilir
  const inline =
    url.searchParams.get("gor") === "1" && /^(application\/pdf|image\/(png|jpeg))$/.test(doc.mime);
  await audit({
    actorUserId: s.userId,
    tenantId: doc.tenantId,
    action: "document.downloaded",
    entity: "Document",
    entityId: doc.id,
    ip: await clientIp(),
  });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": doc.mime,
      "Content-Length": String(data.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(doc.filename)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
