/**
 * Sipariş operasyonu PDF'leri:
 * - Toplama listesi (Türkçe, ekip için): raf sırasına göre, FEFO ile önerilen parti
 * - Lieferschein (Almanca, alıcı için): sipariş başına bir sayfa, fiyat içermez
 * - Kargo etiketi (100×150 mm): sahte (mock) taşıyıcı etiketi; canlı taşıyıcıda PDF taşıyıcıdan gelir
 */
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { formatExpiry } from "@avrupadasat/core/lots";
import { code128Bars } from "./barcode";
import { fonts } from "./pdf";

const MM = 72 / 25.4;
const A4 = { w: 595.28, h: 841.89 };
const BLACK = rgb(0, 0, 0);
const GREY = rgb(0.35, 0.35, 0.35);
const LINE = rgb(0.8, 0.8, 0.8);

type F = { regular: PDFFont; bold: PDFFont };

function fit(text: string, font: PDFFont, size: number, max: number): string {
  if (font.widthOfTextAtSize(text, size) <= max) return text;
  let t = text;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}…`, size) > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

function barcode(page: PDFPage, text: string, x: number, y: number, w: number, h: number) {
  const { bars, modules } = code128Bars(text);
  const m = Math.min(w / (modules + 20), 1.6);
  const bx = x + (w - modules * m) / 2;
  for (const b of bars)
    page.drawRectangle({ x: bx + b.x * m, y, width: b.w * m, height: h, color: BLACK });
}

/** Basit tablo: sütun genişlikleri pt; sayfa dolunca yeni sayfa açar ve başlığı tekrarlar */
function table(
  doc: PDFDocument,
  start: { page: PDFPage; y: number },
  f: F,
  cols: { label: string; w: number; align?: "right" }[],
  rows: string[][],
  opts: { size?: number; x?: number; header?: (p: PDFPage) => number } = {},
) {
  const size = opts.size ?? 9;
  const x0 = opts.x ?? 40;
  let { page, y } = start;
  const head = () => {
    let x = x0;
    for (const c of cols) {
      const tw = f.bold.widthOfTextAtSize(c.label, size);
      page.drawText(c.label, { x: c.align ? x + c.w - tw - 4 : x, y, size, font: f.bold });
      x += c.w;
    }
    y -= 4;
    page.drawLine({
      start: { x: x0, y },
      end: { x: x0 + cols.reduce((s, c) => s + c.w, 0), y },
      thickness: 0.6,
      color: BLACK,
    });
    y -= size + 4;
  };
  head();
  for (const r of rows) {
    if (y < 50) {
      page = doc.addPage([A4.w, A4.h]);
      y = opts.header ? opts.header(page) : A4.h - 50;
      head();
    }
    let x = x0;
    r.forEach((cell, i) => {
      const c = cols[i]!;
      const t = fit(cell, f.regular, size, c.w - 6);
      const tw = f.regular.widthOfTextAtSize(t, size);
      page.drawText(t, { x: c.align ? x + c.w - tw - 4 : x, y, size, font: f.regular });
      x += c.w;
    });
    y -= 3;
    page.drawLine({
      start: { x: x0, y },
      end: { x: x0 + cols.reduce((s, c) => s + c.w, 0), y },
      thickness: 0.3,
      color: LINE,
    });
    y -= size + 4;
  }
  return { page, y };
}

/* ───────────── Toplama listesi ───────────── */

export type PickRow = {
  location: string | null;
  sku: string;
  name: string;
  qty: number;
  lotNo: string | null;
  expiresAt: Date | null;
  /** Bu satırı içeren siparişler (kısa no) */
  orders: string[];
};

export async function pickListPdf(input: {
  title: string;
  createdAt: Date;
  rows: PickRow[];
  warnings: string[];
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const f = await fonts(doc);
  doc.setTitle(input.title);
  const page = doc.addPage([A4.w, A4.h]);
  let y = A4.h - 50;
  page.drawText(input.title, { x: 40, y, size: 16, font: f.bold });
  y -= 16;
  page.drawText(
    `${input.createdAt.toLocaleString("tr-TR", { timeZone: "Europe/Berlin" })} (Berlin) · Raf sırasına göre · Parti FEFO ile önerilir`,
    { x: 40, y, size: 9, font: f.regular, color: GREY },
  );
  y -= 18;
  for (const w of input.warnings) {
    page.drawText(fit(`! ${w}`, f.bold, 9, A4.w - 80), {
      x: 40,
      y,
      size: 9,
      font: f.bold,
      color: rgb(0.7, 0.1, 0.1),
    });
    y -= 13;
  }
  y -= 4;
  table(
    doc,
    { page, y },
    f,
    [
      { label: "✓", w: 22 },
      { label: "Raf", w: 70 },
      { label: "SKU", w: 85 },
      { label: "Ürün", w: 140 },
      { label: "Parti / SKT", w: 95 },
      { label: "Adet", w: 40, align: "right" },
      { label: "", w: 8 },
      { label: "Siparişler", w: 70 },
    ],
    input.rows.map((r) => [
      "☐",
      r.location ?? "—",
      r.sku,
      r.name,
      r.lotNo || r.expiresAt
        ? `${r.lotNo ?? "partisiz"}${r.expiresAt ? ` · ${formatExpiry(r.expiresAt)}` : ""}`
        : "—",
      String(r.qty),
      "",
      r.orders.join(", "),
    ]),
  );
  return doc.save();
}

/* ───────────── Lieferschein ───────────── */

export type DeliveryNote = {
  orderNo: string;
  orderedAt: Date;
  channel: string;
  buyerReference: string | null;
  sender: { name: string; address: string };
  returnAddress: string;
  recipient: {
    company: string | null;
    name: string;
    street: string;
    zip: string;
    city: string;
    country: string;
  };
  lines: { sku: string; name: string; qty: number; lotNo: string | null; expiresAt: Date | null }[];
};

const de = (d: Date) => d.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" });

/** Lieferschein: sipariş başına bir sayfa, Almanca */
export async function deliveryNotesPdf(notes: DeliveryNote[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const f = await fonts(doc);
  doc.setTitle("Lieferschein");
  doc.setLanguage("de-DE");
  for (const n of notes) {
    const page = doc.addPage([A4.w, A4.h]);
    // Gönderici satırı (pencereli zarf üstü)
    page.drawText(fit(`${n.sender.name} · ${n.returnAddress}`, f.regular, 7, 300), {
      x: 56,
      y: A4.h - 140,
      size: 7,
      font: f.regular,
      color: GREY,
    });
    let y = A4.h - 156;
    for (const l of [
      n.recipient.company,
      n.recipient.name,
      n.recipient.street,
      `${n.recipient.zip} ${n.recipient.city}`,
      n.recipient.country === "DE" ? null : n.recipient.country,
    ].filter(Boolean) as string[]) {
      page.drawText(fit(l, f.regular, 10, 240), { x: 56, y, size: 10, font: f.regular });
      y -= 13;
    }
    // Sağ üst: gönderici
    let ry = A4.h - 60;
    page.drawText(fit(n.sender.name, f.bold, 11, 220), { x: 340, y: ry, size: 11, font: f.bold });
    ry -= 13;
    for (const l of n.sender.address.split(/,\s*/)) {
      page.drawText(fit(l, f.regular, 9, 220), { x: 340, y: ry, size: 9, font: f.regular });
      ry -= 11;
    }
    // Bilgi bloğu
    let iy = A4.h - 156;
    const info: [string, string][] = [
      ["Lieferschein-Nr.", n.orderNo],
      ["Bestelldatum", de(n.orderedAt)],
      ["Lieferdatum", de(new Date())],
      ["Kanal", n.channel],
      ...(n.buyerReference ? ([["Ihre Bestellnr.", n.buyerReference]] as [string, string][]) : []),
    ];
    for (const [k, v] of info) {
      page.drawText(k, { x: 340, y: iy, size: 9, font: f.regular, color: GREY });
      page.drawText(fit(v, f.regular, 9, 120), { x: 430, y: iy, size: 9, font: f.regular });
      iy -= 12;
    }
    y = Math.min(y, iy) - 30;
    page.drawText("Lieferschein", { x: 56, y, size: 18, font: f.bold });
    y -= 26;
    const hasLots = n.lines.some((l) => l.lotNo || l.expiresAt);
    const end = table(
      doc,
      { page, y },
      f,
      [
        { label: "Pos.", w: 32 },
        { label: "Artikelnr.", w: 95 },
        { label: "Bezeichnung", w: hasLots ? 215 : 330 },
        ...(hasLots ? [{ label: "Charge / MHD", w: 115 }] : []),
        { label: "Menge", w: 45, align: "right" as const },
      ],
      n.lines.map((l, i) => [
        String(i + 1),
        l.sku,
        l.name,
        ...(hasLots
          ? [`${l.lotNo ?? "—"}${l.expiresAt ? ` · ${formatExpiry(l.expiresAt)}` : ""}`]
          : []),
        String(l.qty),
      ]),
      { x: 56, size: 9.5 },
    );
    let fy = end.y - 16;
    const total = n.lines.reduce((s, l) => s + l.qty, 0);
    end.page.drawText(`Gesamtmenge: ${total}`, { x: 56, y: fy, size: 10, font: f.bold });
    fy -= 24;
    for (const t of [
      "Bitte prüfen Sie die Lieferung bei Erhalt auf Vollständigkeit und Beschädigungen.",
      `Rücksendungen bitte an: ${n.returnAddress}`,
    ]) {
      end.page.drawText(fit(t, f.regular, 9, A4.w - 112), {
        x: 56,
        y: fy,
        size: 9,
        font: f.regular,
        color: GREY,
      });
      fy -= 12;
    }
  }
  return doc.save();
}

/* ───────────── Kargo etiketi (mock) ───────────── */

export async function shippingLabelPdf(l: {
  carrier: string;
  trackingNo: string;
  weightG: number;
  sender: string;
  recipient: {
    company: string | null;
    name: string;
    street: string;
    zip: string;
    city: string;
    country: string;
  };
  orderNo: string;
  demo: boolean;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const f = await fonts(doc);
  const W = 100 * MM;
  const H = 150 * MM;
  const page = doc.addPage([W, H]);
  const pad = 5 * MM;
  page.drawRectangle({
    x: 2,
    y: 2,
    width: W - 4,
    height: H - 4,
    borderColor: BLACK,
    borderWidth: 1,
  });
  page.drawText(l.carrier, { x: pad, y: H - pad - 18, size: 20, font: f.bold });
  page.drawText(`${(l.weightG / 1000).toFixed(2)} kg`, {
    x: W - pad - f.bold.widthOfTextAtSize(`${(l.weightG / 1000).toFixed(2)} kg`, 11),
    y: H - pad - 14,
    size: 11,
    font: f.bold,
  });
  page.drawText(fit(`Von: ${l.sender}`, f.regular, 7, W - 2 * pad), {
    x: pad,
    y: H - pad - 34,
    size: 7,
    font: f.regular,
    color: GREY,
  });
  let y = H - pad - 56;
  page.drawText("An:", { x: pad, y, size: 8, font: f.regular, color: GREY });
  y -= 15;
  for (const t of [
    l.recipient.company,
    l.recipient.name,
    l.recipient.street,
    `${l.recipient.country}-${l.recipient.zip} ${l.recipient.city}`,
  ].filter(Boolean) as string[]) {
    page.drawText(fit(t, f.bold, 12, W - 2 * pad), { x: pad, y, size: 12, font: f.bold });
    y -= 15;
  }
  barcode(page, l.trackingNo, pad, 30 * MM, W - 2 * pad, 22 * MM);
  const tw = f.bold.widthOfTextAtSize(l.trackingNo, 11);
  page.drawText(l.trackingNo, { x: (W - tw) / 2, y: 25 * MM, size: 11, font: f.bold });
  page.drawText(`Ref ${l.orderNo}`, { x: pad, y: 12 * MM, size: 8, font: f.regular });
  if (l.demo) {
    const t = "DEMO – NICHT VERSENDEN";
    page.drawText(t, {
      x: (W - f.bold.widthOfTextAtSize(t, 12)) / 2,
      y: 5 * MM,
      size: 12,
      font: f.bold,
      color: rgb(0.75, 0.1, 0.1),
    });
  }
  return doc.save();
}
