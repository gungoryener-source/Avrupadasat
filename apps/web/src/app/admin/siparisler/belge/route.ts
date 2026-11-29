import { audit } from "@/server/audit";
import { deliveryNotesFile, MAX_BULK, pickListFile } from "@/server/fulfillment";
import { requireStaff } from "@/server/session";

export const runtime = "nodejs";

/** Seçili siparişler için toplama listesi veya Lieferschein (PDF). ?tur=toplama|lieferschein&ids=… */
export async function GET(req: Request) {
  const s = await requireStaff("order.read");
  const url = new URL(req.url);
  const tur = url.searchParams.get("tur");
  const ids = url.searchParams
    .getAll("ids")
    .flatMap((v) => v.split(","))
    .filter((v) => /^[a-z0-9]{10,40}$/i.test(v))
    .slice(0, MAX_BULK);
  if (!ids.length) return new Response("Sipariş seçin", { status: 400 });
  const pdf =
    tur === "lieferschein"
      ? await deliveryNotesFile(s.actor, ids)
      : tur === "toplama"
        ? await pickListFile(s.actor, ids)
        : null;
  if (!pdf) return new Response("Uygun sipariş yok", { status: 404 });
  await audit({
    actorUserId: s.userId,
    action: "data.exported",
    entity: "Order",
    meta: { document: tur, orders: ids.length },
  });
  const name = `${tur === "lieferschein" ? "lieferschein" : "toplama-listesi"}-${new Date().toISOString().slice(0, 10)}.pdf`;
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
