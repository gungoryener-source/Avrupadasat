import { storeEnabled } from "@avrupadasat/core/shop";
import { shopInvoicePdf } from "@/server/shop-invoice";
import { shopOrderByToken } from "@/server/shop";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!storeEnabled()) return new Response("Nicht gefunden", { status: 404 });
  const o = await shopOrderByToken((await params).token);
  if (!o || o.status === "PENDING_PAYMENT" || o.status === "CANCELED")
    return new Response("Nicht gefunden", { status: 404 });
  const pdf = await shopInvoicePdf(o);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Rechnung-${o.number}.pdf"`,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
