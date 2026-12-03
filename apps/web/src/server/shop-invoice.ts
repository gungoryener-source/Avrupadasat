/**
 * D4 — /shop alıcı faturası (Rechnung, PDF). Fatura numarası sipariş numarasıdır (tekil).
 * TODO(verify): vergi danışmanı — numaralandırma, B2C fatura zorunluluğu/biçimi, OSS.
 */
import { PDFDocument, rgb } from "pdf-lib";
import { netOf } from "@avrupadasat/core/catalog";
import { company } from "@avrupadasat/core/company.config";
import { seller } from "@avrupadasat/core/shop-legal";
import { euroDe } from "@avrupadasat/core/shop";
import { fonts } from "./pdf";
import type { readShopData } from "./shop";

export async function shopInvoicePdf(o: {
  number: string;
  paidAt: Date | null;
  shippedAt: Date | null;
  createdAt: Date;
  data: ReturnType<typeof readShopData>;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const { regular, bold } = await fonts(doc);
  const page = doc.addPage([595, 842]);
  const c = company();
  const s = seller(c);
  let y = 790;
  const L = 50;
  const R = 545;
  const text = (t: string, x: number, size = 10, f = regular) =>
    page.drawText(t, { x, y, size, font: f, color: rgb(0.04, 0.07, 0.14) });
  const right = (t: string, size = 10, f = regular) =>
    page.drawText(t, { x: R - f.widthOfTextAtSize(t, size), y, size, font: f });
  text(s.name, L, 12, bold);
  y -= 14;
  text(s.address, L, 9);
  y -= 12;
  text(
    `${s.email}${c.vatId ? ` · USt-IdNr. ${c.vatId}` : c.taxNumber ? ` · St.-Nr. ${c.taxNumber}` : " · [USt-IdNr./Steuernummer]"}`,
    L,
    9,
  );
  y -= 40;
  const b = o.data.buyer;
  for (const l of [`${b.firstName} ${b.lastName}`, b.street, `${b.zip} ${b.city}`, "Deutschland"]) {
    text(l, L);
    y -= 13;
  }
  y -= 20;
  text("Rechnung", L, 18, bold);
  y -= 22;
  const d = (x: Date | null) =>
    x ? x.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" }) : "—";
  text(`Rechnungs-Nr.: ${o.number}`, L);
  right(`Rechnungsdatum: ${d(o.paidAt ?? o.createdAt)}`);
  y -= 13;
  text(`Bestell-Nr.: ${o.number}`, L);
  right(`Lieferdatum: ${o.shippedAt ? d(o.shippedAt) : "entspricht Versanddatum"}`);
  y -= 28;
  text("Menge", L, 9, bold);
  text("Artikel", L + 50, 9, bold);
  right("Betrag (brutto)", 9, bold);
  y -= 6;
  page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 0.5 });
  y -= 14;
  for (const i of o.data.items) {
    text(String(i.quantity), L);
    text(i.title.slice(0, 70), L + 50);
    right(euroDe(i.unitCents * i.quantity));
    y -= 15;
  }
  const a = o.data.amounts;
  if (a.shippingCents) {
    text("1", L);
    text("Versand", L + 50);
    right(euroDe(a.shippingCents));
    y -= 15;
  }
  page.drawLine({ start: { x: L, y: y + 6 }, end: { x: R, y: y + 6 }, thickness: 0.5 });
  y -= 10;
  const net = netOf(a.totalCents);
  for (const [k, v, f] of [
    ["Nettobetrag", euroDe(net), regular],
    ["zzgl. 19 % USt.", euroDe(a.totalCents - net), regular],
    ["Gesamtbetrag", euroDe(a.totalCents), bold],
  ] as const) {
    text(k, L + 300, 10, f);
    right(v, 10, f);
    y -= 15;
  }
  y -= 20;
  text("Der Rechnungsbetrag wurde bereits bezahlt.", L, 9);
  y -= 30;
  text(
    [
      c.registerCourt && `${c.registerCourt} ${c.registerNumber}`,
      c.managingDirectors && `Geschäftsführung: ${c.managingDirectors}`,
    ]
      .filter(Boolean)
      .join(" · ") || " ",
    L,
    8,
  );
  return doc.save();
}
