import { hit } from "@/server/rate-limit";
import { clientIp } from "@/server/session";
import { lookupTariff } from "@/server/taric";

export const runtime = "nodejs";

/** Herkese açık tarife sorgusu (yerel TARIC verisi, Türkiye menşei). IP başına hız sınırlı. */
export async function GET(req: Request) {
  const ip = await clientIp();
  if (!(await hit(`tarife:${ip ?? "?"}`, 60, 600)))
    return Response.json(
      { ok: false, error: "Çok fazla sorgu. Birkaç dakika sonra deneyin." },
      { status: 429 },
    );
  const kod = (new URL(req.url).searchParams.get("kod") ?? "").slice(0, 32);
  const r = await lookupTariff(kod);
  return Response.json(r, {
    status: r.ok || r.suggestions ? 200 : 400,
    headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" },
  });
}
