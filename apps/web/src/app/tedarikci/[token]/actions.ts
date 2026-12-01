"use server";
import { shipDropship } from "@/server/dropship";
import { hit } from "@/server/rate-limit";
import { clientIp } from "@/server/session";

export type ShipState = { ok?: true; error?: string } | undefined;

export async function shipDropshipAction(_: ShipState, fd: FormData): Promise<ShipState> {
  const ip = await clientIp();
  if (!(await hit(`supplier:ip:${ip ?? "?"}`, 60, 3600)))
    return { error: "Çok fazla deneme. Biraz sonra tekrar deneyin." };
  const token = String(fd.get("token") ?? "");
  const r = await shipDropship(
    token,
    String(fd.get("poId") ?? ""),
    String(fd.get("carrier") ?? ""),
    String(fd.get("trackingNo") ?? ""),
  );
  // Sayfa yenilenmez: başarı mesajı formda kalır; sonraki ziyarette sipariş "Gönderildi" görünür
  return r.ok ? { ok: true } : { error: r.error };
}
