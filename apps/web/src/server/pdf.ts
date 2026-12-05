import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { brand } from "@avrupadasat/core/brand.config";
import { LINE_DE, servicePeriod } from "@avrupadasat/core/invoice";
import type { QuoteScope } from "@avrupadasat/core/contract";
import { formatEur, type QuoteLine } from "@avrupadasat/core/pricing";

/** DejaVu Sans: Türkçe karakterleri (ş, ğ, ı, İ) destekler; serbest lisans */
export async function fonts(doc: PDFDocument) {
  const dir = path.join(process.cwd(), "assets", "fonts");
  doc.registerFontkit(fontkit);
  const [regular, bold] = await Promise.all([
    readFile(path.join(dir, "DejaVuSans.ttf")),
    readFile(path.join(dir, "DejaVuSans-Bold.ttf")),
  ]);
  return {
    regular: await doc.embedFont(regular, { subset: true }),
    bold: await doc.embedFont(bold, { subset: true }),
  };
}

export function wrap(text: string, font: PDFFont, size: number, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) > max && line) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

export interface QuotePdfInput {
  number: string;
  companyName: string;
  email: string;
  createdAt: Date;
  validUntil: Date;
  packageName: string;
  lines: QuoteLine[];
  oneTimeCents: number;
  monthlyCents: number;
  priceListVersion: string;
  acceptedAt?: Date | null;
  acceptedByName?: string | null;
  /** Faz 6c: dahil/hariç kalemler, kuruluş harç aralığı, sözleşme belge sürümleri */
  scope?: QuoteScope;
  termsVersion?: string;
  avvVersion?: string;
  revision?: number;
}

const RED = rgb(0.784, 0.063, 0.18);
const INK = rgb(0.043, 0.075, 0.141);
const MUTE = rgb(0.357, 0.392, 0.471);

export async function quotePdf(q: QuotePdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Teklif ${q.number}`);
  doc.setAuthor(brand.name);
  doc.setLanguage("tr-TR");
  const { regular, bold } = await fonts(doc);
  const page: PDFPage = doc.addPage([595.28, 841.89]);
  const L = 50;
  const W = 495;
  let y = 790;
  const d = (x: Date) => x.toLocaleDateString("tr-TR");

  page.drawRectangle({ x: L, y: y - 6, width: 30, height: 30, color: RED });
  page.drawText(brand.monogram, { x: L + 6, y: y + 4, size: 11, font: bold, color: rgb(1, 1, 1) });
  page.drawText(brand.name, { x: L + 40, y: y + 8, size: 16, font: bold, color: INK });
  page.drawText(brand.tagline, { x: L + 40, y: y - 6, size: 8, font: regular, color: MUTE });
  page.drawText("TEKLİF", { x: L + W - 80, y: y + 8, size: 16, font: bold, color: RED });
  page.drawText(q.number, { x: L + W - 80, y: y - 6, size: 9, font: regular, color: MUTE });

  y -= 60;
  page.drawText(q.companyName, { x: L, y, size: 13, font: bold, color: INK });
  page.drawText(q.email, { x: L, y: y - 16, size: 9, font: regular, color: MUTE });
  page.drawText(`Tarih: ${d(q.createdAt)}`, {
    x: L + W - 150,
    y,
    size: 9,
    font: regular,
    color: INK,
  });
  page.drawText(`Geçerlilik: ${d(q.validUntil)}`, {
    x: L + W - 150,
    y: y - 14,
    size: 9,
    font: regular,
    color: INK,
  });
  page.drawText(`Paket: ${q.packageName}`, { x: L, y: y - 40, size: 11, font: bold, color: INK });

  y -= 74;
  page.drawRectangle({ x: L, y: y - 6, width: W, height: 22, color: rgb(0.96, 0.97, 0.98) });
  page.drawText("Açıklama", { x: L + 8, y, size: 9, font: bold, color: INK });
  page.drawText("Tür", { x: L + 330, y, size: 9, font: bold, color: INK });
  page.drawText("Tutar", { x: L + W - 60, y, size: 9, font: bold, color: INK });
  y -= 26;
  for (const line of q.lines) {
    const rows = wrap(line.description, regular, 9, 310);
    rows.forEach((r, i) =>
      page.drawText(r, { x: L + 8, y: y - i * 12, size: 9, font: regular, color: INK }),
    );
    page.drawText(line.recurring ? "Aylık" : "Tek sefer", {
      x: L + 330,
      y,
      size: 9,
      font: regular,
      color: MUTE,
    });
    const amount = formatEur(line.quantity * line.unitCents);
    page.drawText(amount, {
      x: L + W - 8 - regular.widthOfTextAtSize(amount, 9),
      y,
      size: 9,
      font: regular,
      color: INK,
    });
    y -= rows.length * 12 + 10;
    page.drawLine({
      start: { x: L, y: y + 4 },
      end: { x: L + W, y: y + 4 },
      thickness: 0.5,
      color: rgb(0.9, 0.91, 0.94),
    });
  }
  y -= 10;
  for (const [label, cents] of [
    ["Tek seferlik toplam", q.oneTimeCents],
    ["Aylık toplam", q.monthlyCents],
  ] as const) {
    const v = formatEur(cents);
    page.drawText(label, { x: L + 300, y, size: 10, font: bold, color: INK });
    page.drawText(v, {
      x: L + W - 8 - bold.widthOfTextAtSize(v, 11),
      y,
      size: 11,
      font: bold,
      color: INK,
    });
    y -= 18;
  }

  y -= 20;
  let page2: PDFPage = page;
  const ensure = (h: number) => {
    if (y - h < 50) {
      page2 = doc.addPage([595.28, 841.89]);
      y = 790;
    }
  };
  const block = (title: string, items: string[]) => {
    ensure(30);
    page2.drawText(title, { x: L, y, size: 9.5, font: bold, color: INK });
    y -= 14;
    for (const it of items)
      for (const [i, r] of wrap(it, regular, 8.5, W - 12).entries()) {
        ensure(12);
        page2.drawText(i === 0 ? `• ${r}` : r, {
          x: L + (i === 0 ? 0 : 9),
          y,
          size: 8.5,
          font: regular,
          color: INK,
        });
        y -= 11;
      }
    y -= 6;
  };
  if (q.scope) {
    block("Teklife dahil", q.scope.included);
    block("Teklife dahil değil", q.scope.excluded);
    if (q.scope.formationFees)
      block("Kuruluşta üçüncü taraf masrafları (tahmini, teklif tutarına dahil değil)", [
        `${formatEur(q.scope.formationFees.minCents)} – ${formatEur(q.scope.formationFees.maxCents)} (noter, ticaret sicili; KDV hariç). ${q.scope.formationFees.capitalNote}.`,
      ]);
  }
  const notes = [
    ...(q.termsVersion
      ? [
          `Sözleşme belgeleri: Hizmet şartları sürüm ${q.termsVersion}${q.avvVersion ? `, veri işleme sözleşmesi (AVV) sürüm ${q.avvVersion}` : ""}${q.revision && q.revision > 1 ? `. Bu teklif ${q.revision}. revizyondur; önceki sürümlerin yerine geçer` : ""}.`,
        ]
      : []),
    "Tutarlar KDV hariçtir.",
    "Noter, ticaret sicili ve devlet harçları ile şirket sermayesi fiyata dahil değildir; gerçekleşen tutar birebir yansıtılır.",
    "Depolama, mal kabul, paketleme, iade ve kargo bedelleri yayınlanan fiyat listesine göre kullanım kadar faturalanır. Kurulum ücreti yoktur; aylık hizmetler bir ay önceden bildirimle feshedilebilir.",
    `Fiyat listesi: ${q.priceListVersion}.`,
    brand.independenceNotice,
  ];
  for (const n of notes) {
    for (const r of wrap(n, regular, 8, W)) {
      ensure(12);
      page2.drawText(r, { x: L, y, size: 8, font: regular, color: MUTE });
      y -= 11;
    }
    y -= 3;
  }

  if (q.acceptedAt) {
    ensure(60);
    y -= 14;
    page2.drawRectangle({
      x: L,
      y: y - 30,
      width: W,
      height: 40,
      borderColor: rgb(0.075, 0.54, 0.29),
      borderWidth: 1,
    });
    page2.drawText(
      `Çevrimiçi onaylandı: ${q.acceptedAt.toLocaleString("tr-TR")} — ${q.acceptedByName ?? ""}`,
      {
        x: L + 10,
        y: y - 14,
        size: 9,
        font: bold,
        color: rgb(0.075, 0.54, 0.29),
      },
    );
  }
  return doc.save();
}

export interface InvoicePdfInput {
  kind: "INVOICE" | "CREDIT_NOTE";
  number: string;
  period: string;
  issuedAt: Date;
  dueAt: Date | null;
  seller: {
    name: string;
    address: string;
    vatId: string;
    taxNumber: string;
    registerCourt: string;
    registerNumber: string;
    managingDirectors: string;
    /** Şahıs işletmesi: sicil ve "Geschäftsführung" satırı yok (sahibin adı zaten unvanda) */
    soleTrader?: boolean;
    email: string;
    iban: string;
    bic: string;
    bank: string;
  };
  buyer: { name: string; address: string; vatId: string | null };
  lines: {
    code?: string;
    description: string;
    quantity: number;
    unitCents: number;
    totalCents: number;
  }[];
  netCents: number;
  vatRatePct: number;
  vatCents: number;
  grossCents: number;
  vatNote: { de: string; tr: string } | null;
  /** İptal faturasında iptal edilen faturanın numarası */
  precedingNumber?: string | null;
  /** Factur-X / ZUGFeRD XML (PDF'e gömülür) */
  facturXml?: string;
}

/** Eksik şirket alanı faturada köşeli parantezle görünür (yer tutucu, derleme uyarısıyla birlikte) */
const ph = (v: string, label: string) => v || `[${label}]`;

/**
 * Fatura / iptal faturası PDF'i. Almanca yasal metin, altında Türkçe açıklama (§ 14 Abs. 4 UStG
 * zorunlu alanları: taraflar, vergi no, tarih, numara, hizmet ve dönemi, net/KDV/brüt, vergi notu).
 */
export async function invoicePdf(inv: InvoicePdfInput): Promise<Uint8Array> {
  const credit = inv.kind === "CREDIT_NOTE";
  const doc = await PDFDocument.create();
  doc.setTitle(`${credit ? "Stornorechnung" : "Rechnung"} ${inv.number}`);
  doc.setAuthor(inv.seller.name || brand.name);
  doc.setLanguage("de-DE");
  const { regular, bold } = await fonts(doc);
  const page = doc.addPage([595.28, 841.89]);
  const L = 50;
  const W = 495;
  const R = L + W;
  const d = (x: Date) => x.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" });
  const right = (t: string, y: number, size = 9, f = regular, color = INK) =>
    page.drawText(t, { x: R - f.widthOfTextAtSize(t, size), y, size, font: f, color });
  let y = 790;
  // Gönderici
  page.drawRectangle({ x: L, y: y - 6, width: 30, height: 30, color: RED });
  page.drawText(brand.monogram, { x: L + 6, y: y + 4, size: 11, font: bold, color: rgb(1, 1, 1) });
  page.drawText(ph(inv.seller.name, "Firmenname"), {
    x: L + 40,
    y: y + 8,
    size: 14,
    font: bold,
    color: INK,
  });
  page.drawText(ph(inv.seller.address, "Anschrift"), {
    x: L + 40,
    y: y - 6,
    size: 8,
    font: regular,
    color: MUTE,
  });
  right(credit ? "STORNORECHNUNG" : "RECHNUNG", y + 8, 15, bold, RED);
  right(credit ? "İptal faturası" : "Fatura", y - 6, 8, regular, MUTE);
  y -= 50;
  // Alıcı
  page.drawText("Rechnungsempfänger / Alıcı", { x: L, y, size: 7, font: regular, color: MUTE });
  let by = y - 14;
  for (const t of [inv.buyer.name, ...inv.buyer.address.split(/,\s*|\n/)].filter(Boolean)) {
    for (const r of wrap(t, regular, 10, 260)) {
      page.drawText(r, {
        x: L,
        y: by,
        size: 10,
        font: t === inv.buyer.name ? bold : regular,
        color: INK,
      });
      by -= 13;
    }
  }
  if (inv.buyer.vatId) {
    page.drawText(`USt-IdNr.: ${inv.buyer.vatId}`, {
      x: L,
      y: by,
      size: 9,
      font: regular,
      color: INK,
    });
    by -= 13;
  }
  // Belge bilgileri
  const sp = servicePeriod(inv.period);
  const info: [string, string][] = [
    [credit ? "Storno-Nr. / Belge no" : "Rechnungs-Nr. / Fatura no", inv.number],
    ["Rechnungsdatum / Tarih", d(inv.issuedAt)],
    ["Leistungszeitraum / Dönem", `${d(sp.from)} – ${d(sp.to)}`],
    ...(inv.precedingNumber
      ? ([["Zu Rechnung / İptal edilen", inv.precedingNumber]] as [string, string][])
      : []),
    ...(inv.dueAt && !credit ? ([["Fällig am / Vade", d(inv.dueAt)]] as [string, string][]) : []),
  ];
  let iy = y - 14;
  for (const [k, v] of info) {
    page.drawText(k, { x: L + 255, y: iy, size: 8, font: regular, color: MUTE });
    right(v, iy, 9, bold);
    iy -= 14;
  }
  y = Math.min(by, iy) - 24;
  // Kalemler
  page.drawRectangle({ x: L, y: y - 6, width: W, height: 22, color: rgb(0.96, 0.97, 0.98) });
  for (const [t, x] of [
    ["Leistung / Hizmet", 8],
    ["Menge", 290],
    ["Einzelpreis", 345],
  ] as const)
    page.drawText(t, { x: L + x, y, size: 8.5, font: bold, color: INK });
  right("Betrag", y, 8.5, bold);
  y -= 24;
  for (const l of inv.lines) {
    if (y < 190) {
      page.drawText("… (Fortsetzung in der E-Rechnung)", {
        x: L + 8,
        y,
        size: 8,
        font: regular,
        color: MUTE,
      });
      y -= 14;
      break;
    }
    // Almanca ad (kod biliniyorsa) üstte, Türkçe açıklama altta
    const de = l.code ? LINE_DE[l.code] : undefined;
    const tr =
      l.code === "DISB" ? l.description.replace(/^Masraf yansıtma:\s*/, "") : l.description;
    const rows = [
      ...(de ? wrap(de, regular, 9, 270).map((t) => [t, INK, 9] as const) : []),
      ...wrap(tr, regular, de ? 8 : 9, 270).map((t) => [t, de ? MUTE : INK, de ? 8 : 9] as const),
    ];
    rows.forEach(([r, color, size], i) =>
      page.drawText(r, { x: L + 8, y: y - i * 12, size, font: regular, color }),
    );
    page.drawText(String(l.quantity), { x: L + 290, y, size: 9, font: regular, color: INK });
    page.drawText(formatEur(l.unitCents, { decimals: true }), {
      x: L + 345,
      y,
      size: 9,
      font: regular,
      color: INK,
    });
    right(formatEur(l.totalCents, { decimals: true }), y);
    y -= rows.length * 12 + 8;
  }
  page.drawLine({
    start: { x: L + 280, y: y + 4 },
    end: { x: R, y: y + 4 },
    thickness: 0.5,
    color: MUTE,
  });
  y -= 10;
  for (const [label, cents, f] of [
    ["Nettobetrag / Net", inv.netCents, regular],
    [`USt. ${inv.vatRatePct} % / KDV`, inv.vatCents, regular],
    [credit ? "Storno gesamt / Toplam" : "Gesamtbetrag / Toplam", inv.grossCents, bold],
  ] as const) {
    page.drawText(label, { x: L + 255, y, size: 10, font: f, color: INK });
    right(formatEur(cents, { decimals: true }), y, 10, f);
    y -= 16;
  }
  y -= 12;
  const notes: [string, boolean][] = [];
  if (inv.vatNote) notes.push([inv.vatNote.de, true], [inv.vatNote.tr, false]);
  if (!credit)
    notes.push(
      [
        `Bitte überweisen Sie den Betrag bis ${inv.dueAt ? d(inv.dueAt) : "zum Fälligkeitsdatum"} unter Angabe der Rechnungsnummer ${inv.number}.`,
        true,
      ],
      [`Ödemenin açıklama alanına fatura numarasını (${inv.number}) yazınız.`, false],
    );
  else
    notes.push([
      `Diese Stornorechnung hebt die Rechnung ${inv.precedingNumber ?? ""} vollständig auf.`,
      true,
    ]);
  for (const [n, strong] of notes)
    for (const r of wrap(n, strong ? bold : regular, 8.5, W)) {
      page.drawText(r, {
        x: L,
        y,
        size: 8.5,
        font: strong ? bold : regular,
        color: strong ? INK : MUTE,
      });
      y -= 12;
    }
  // Alt bilgi: şirket, vergi, banka
  const s = inv.seller;
  const foot = [
    `${ph(s.name, "Firmenname")} · ${ph(s.address, "Anschrift")}`,
    [
      ...(s.soleTrader
        ? []
        : [
            s.registerCourt || s.registerNumber
              ? `${s.registerCourt} ${s.registerNumber}`.trim()
              : "[Registergericht, HRB]",
            s.managingDirectors ? `Geschäftsführung: ${s.managingDirectors}` : "[Geschäftsführung]",
          ]),
      s.vatId
        ? `USt-IdNr.: ${s.vatId}`
        : s.taxNumber
          ? `St.-Nr.: ${s.taxNumber}`
          : "[USt-IdNr. / St.-Nr.]",
    ].join(" · "),
    `Bank: ${ph(s.bank, "Bank")} · IBAN ${ph(s.iban, "IBAN")} · BIC ${ph(s.bic, "BIC")} · ${s.email}`,
  ];
  let fy = 60;
  page.drawLine({
    start: { x: L, y: fy + 26 },
    end: { x: R, y: fy + 26 },
    thickness: 0.5,
    color: MUTE,
  });
  for (const f of foot) {
    page.drawText(f.length > 140 ? `${f.slice(0, 139)}…` : f, {
      x: L,
      y: fy + 14,
      size: 7,
      font: regular,
      color: MUTE,
    });
    fy -= 10;
  }
  if (inv.facturXml)
    await doc.attach(Buffer.from(inv.facturXml, "utf8"), "factur-x.xml", {
      mimeType: "text/xml",
      description: "Factur-X / ZUGFeRD (EN 16931)",
      creationDate: inv.issuedAt,
      modificationDate: inv.issuedAt,
    });
  return doc.save();
}
