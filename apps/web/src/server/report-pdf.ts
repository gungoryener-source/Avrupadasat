/**
 * Uygunluk raporu PDF'i (Türkçe, A4, çok sayfalı). Görünen her sayı core/eligibility
 * viewReport'tan gelir; sayfa ve PDF aynı kaynağı kullanır.
 */
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { brand } from "@avrupadasat/core/brand.config";
import {
  CHANNELS,
  COMPANY_MODELS,
  REPORT_DISCLAIMER,
  type ReportView,
} from "@avrupadasat/core/eligibility";
import { RESEARCH_TOPICS } from "@avrupadasat/core/import-check";
import { SCENARIO_NOTES, freightOf } from "@avrupadasat/core/offer";
import { formatEur } from "@avrupadasat/core/pricing";
import { fonts, wrap } from "./pdf";

const RED = rgb(0.784, 0.063, 0.18);
const INK = rgb(0.043, 0.075, 0.141);
const MUTE = rgb(0.357, 0.392, 0.471);
const LEVEL = { gerekli: "Gerekli", muhtemel: "Muhtemelen gerekli", kontrol: "Kontrol edilmeli" };

export interface ReportPdfMeta {
  companyName: string;
  version: number;
  date: Date;
  validUntil: Date | null;
  draft: boolean;
}

class Writer {
  page!: PDFPage;
  y = 0;
  readonly L = 50;
  readonly W = 495;
  constructor(
    private doc: PDFDocument,
    private regular: PDFFont,
    private bold: PDFFont,
    private footer: string,
  ) {
    this.newPage();
  }
  newPage() {
    this.page = this.doc.addPage([595.28, 841.89]);
    this.y = 790;
    this.page.drawText(this.footer, { x: this.L, y: 30, size: 7, font: this.regular, color: MUTE });
  }
  need(h: number) {
    if (this.y - h < 60) this.newPage();
  }
  text(s: string, o: { size?: number; bold?: boolean; color?: typeof INK; indent?: number } = {}) {
    const size = o.size ?? 9.5;
    const font = o.bold ? this.bold : this.regular;
    const lines = wrap(s, font, size, this.W - (o.indent ?? 0));
    for (const line of lines) {
      this.need(size + 4);
      this.page.drawText(line, {
        x: this.L + (o.indent ?? 0),
        y: this.y,
        size,
        font,
        color: o.color ?? INK,
      });
      this.y -= size + 4;
    }
  }
  heading(s: string) {
    this.need(40);
    this.y -= 10;
    this.page.drawText(s, { x: this.L, y: this.y, size: 12, font: this.bold, color: RED });
    this.y -= 18;
  }
  row(label: string, value: string) {
    this.need(16);
    this.page.drawText(label, { x: this.L, y: this.y, size: 9.5, font: this.regular, color: MUTE });
    const w = this.bold.widthOfTextAtSize(value, 9.5);
    this.page.drawText(value, {
      x: this.L + this.W - w,
      y: this.y,
      size: 9.5,
      font: this.bold,
      color: INK,
    });
    this.y -= 15;
  }
  gap(h = 6) {
    this.y -= h;
  }
}

export async function reportPdf(v: ReportView, m: ReportPdfMeta): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Avrupa Uygunluk Raporu — ${m.companyName}`);
  doc.setAuthor(brand.name);
  doc.setLanguage("tr-TR");
  const { regular, bold } = await fonts(doc);
  const d = (x: Date) => x.toLocaleDateString("tr-TR");
  const w = new Writer(
    doc,
    regular,
    bold,
    `${brand.name} · Avrupa Uygunluk Raporu · sürüm ${m.version} · ön bilgilendirmedir, danışmanlık değildir`,
  );
  const c = v.content;
  let sec = 0;
  const h = (t: string) => w.heading(`${++sec}. ${t}`);

  w.page.drawRectangle({ x: w.L, y: w.y - 6, width: 30, height: 30, color: RED });
  w.page.drawText(brand.monogram, {
    x: w.L + 6,
    y: w.y + 4,
    size: 11,
    font: bold,
    color: rgb(1, 1, 1),
  });
  w.page.drawText(brand.name, { x: w.L + 40, y: w.y + 8, size: 16, font: bold, color: INK });
  w.page.drawText(brand.tagline, { x: w.L + 40, y: w.y - 6, size: 8, font: regular, color: MUTE });
  w.y -= 50;
  w.text("AVRUPA UYGUNLUK RAPORU", { size: 16, bold: true, color: RED });
  w.text(m.companyName, { size: 13, bold: true });
  w.text(
    `Tarih: ${d(m.date)} · Sürüm ${m.version}${m.validUntil ? ` · Bağlantı geçerliliği: ${d(m.validUntil)}` : ""}`,
    { color: MUTE },
  );
  if (m.draft) w.text("TASLAK — müşteriye gönderilmedi", { bold: true, color: RED });

  if (c.summary.trim()) {
    w.heading("Özet");
    for (const p of c.summary.split(/\n{2,}/)) {
      w.text(p.replace(/\n/g, " "));
      w.gap(4);
    }
  }

  if (c.product?.description || c.tariff) {
    h("Ürün ve gümrük tarifesi");
    if (c.product?.description) w.text(`Ürün: ${c.product.description}`, { bold: true });
    if (c.product?.gtip) w.text(`GTİP: ${c.product.gtip}`);
    if (c.tariff) {
      w.text(`AB tarife kodu (TARIC): ${c.tariff.code} — ${c.tariff.description}`);
      w.text(
        `Türkiye menşeli ürün için gümrük vergisi: ${
          c.tariff.headline
            ? `${c.tariff.headline.duty} (${c.tariff.headline.basis})`
            : "gümrük müşaviriyle netleştirilecek"
        }`,
        { bold: true },
      );
      if (c.tariff.defence.length)
        w.text(`Ek önlemler: ${c.tariff.defence.map((d) => `${d.label}: ${d.duty}`).join(" · ")}`);
      if (c.tariff.controls.length)
        w.text(
          `İstenebilecek belge ve kontroller: ${c.tariff.controls.map((x) => x.label).join(" · ")}`,
        );
      w.text(
        `Kaynak: Avrupa Komisyonu TARIC verisi (${c.tariff.dataMonth}). Kesin sınıflandırma gümrük müşaviri veya bağlayıcı tarife bilgisiyle yapılır.`,
        { size: 8.5, color: MUTE },
      );
    }
  }

  h("Uyum kontrol listesi");
  for (const item of c.checklist) {
    w.text(`• ${item.title} (${LEVEL[item.level]})`, { bold: true });
    w.text(item.why, { indent: 12, color: MUTE });
    w.gap(3);
  }

  if (v.findings.length) {
    h("Ürüne özel araştırma bulguları");
    w.text("Resmî kaynaklarda yapılan araştırmanın uzmanlarımızca kontrol edilmiş özeti.", {
      color: MUTE,
    });
    for (const f of v.findings) {
      w.text(`• ${f.title} (${LEVEL[f.level]} · ${RESEARCH_TOPICS[f.topic]})`, { bold: true });
      w.text(f.finding, { indent: 12 });
      for (const s of f.sources)
        w.text(`Kaynak: ${s.title.slice(0, 90)} (${new URL(s.url).hostname})`, {
          indent: 12,
          size: 7.5,
          color: MUTE,
        });
      w.gap(3);
    }
  }

  h("Almanya ithalat adımları");
  v.steps.forEach((st, i) => {
    w.text(`${i + 1}. ${st.title}`, { bold: true });
    w.text(st.detail, { indent: 12, color: MUTE });
    w.gap(2);
  });

  h("Tahmini gümrük ve ithalat KDV'si (örnek sevkiyat)");
  if (c.customs.goodsValueCents === 0) {
    w.text("Örnek sevkiyat mal değeri henüz girilmedi; tahmin görüşmede birlikte yapılacak.", {
      color: MUTE,
    });
  } else {
    w.row("Mal değeri", formatEur(c.customs.goodsValueCents));
    w.row("Navlun ve sigorta (AB sınırına kadar)", formatEur(c.customs.freightCents));
    w.row("Gümrük kıymeti", formatEur(v.customs.customsValueCents));
    if (v.customs.dutyCents === null) {
      w.text(
        "Gümrük vergisi oranı ürünün GTİP/TARIC kodu netleşince hesaplanacak. Türkiye menşeli sanayi ürünlerinde A.TR belgesiyle gümrük vergisi çoğunlukla uygulanmaz; tarım ürünlerinde farklıdır.",
        { color: MUTE },
      );
    } else {
      w.row(`Gümrük vergisi (%${c.customs.dutyRatePct})`, formatEur(v.customs.dutyCents));
      w.row(
        `İthalat KDV'si (%${v.customs.importVatPct}, tahmini)`,
        formatEur(v.customs.importVatCents!),
      );
      w.text(
        "İthalat KDV'si, Almanya'da KDV kaydı olan ithalatçı tarafından genellikle indirim konusu yapılabilir; nakit akışı etkisi vardır.",
        { color: MUTE },
      );
    }
  }

  h("Önerilen şirket modeli");
  w.text(COMPANY_MODELS[c.companyModel], { bold: true });
  w.text(c.companyReason);

  h("Satış kanalı önerisi");
  for (const ch of c.channels) {
    w.text(`• ${CHANNELS[ch.code]}`, { bold: true });
    w.text(ch.reason, { indent: 12, color: MUTE });
  }

  h("Tahmini aylık maliyet");
  w.text(
    `Varsayımlar: ${c.cost.pallets} palet stok, ayda ${c.cost.ordersPerMonth} sipariş, ${c.cost.skus} ürün çeşidi${c.cost.marketplace ? ", pazaryeri yönetimi" : ""}${c.cost.customerService ? ", Almanca müşteri hizmetleri" : ""}${c.cost.accounting ? ", muhasebe" : ""}.`,
    { color: MUTE },
  );
  w.row("Depolama", formatEur(v.monthly.storage));
  w.row("Toplama ve paketleme", formatEur(v.monthly.pickPack));
  w.row(`Paket aboneliği (${v.packageName})`, formatEur(v.monthly.subscription));
  if (v.monthly.extras) w.row("Ek hizmetler", formatEur(v.monthly.extras));
  w.row("Aylık toplam (KDV hariç)", formatEur(v.monthly.total));
  if (v.monthly.perOrder)
    w.row("Sipariş başına", formatEur(v.monthly.perOrder, { decimals: true }));
  w.text("Kargo ücretleri ve kuruluş masrafları bu tahmine dahil değildir.", { color: MUTE });

  if (v.offer && c.offer) {
    const o = c.offer;
    h("Senaryolar ve ilk yıl tahmini maliyet");
    w.text(
      "Aylık hizmet bedeli üç senaryoda aynıdır; fark şirket kuruluşu veya vergi kaydındadır. İthalat KDV'si dahil değildir.",
      { color: MUTE },
    );
    for (const x of v.offer.scenarios) {
      w.gap(4);
      w.text(`${x.name}${x.code === o.recommended ? "  (Önerimiz)" : ""}`, {
        bold: true,
        color: x.code === o.recommended ? RED : INK,
      });
      w.row(
        "Hizmet ücreti (tek seferlik)",
        x.serviceCents === null ? "Teklifte belirlenir" : formatEur(x.serviceCents),
      );
      if (x.thirdParty.maxCents > 0)
        w.row(
          "Noter, sicil ve Türkiye masrafları (tahmini)",
          `${formatEur(x.thirdParty.minCents)} – ${formatEur(x.thirdParty.maxCents)}`,
        );
      w.row("Aylık hizmet bedeli", formatEur(x.monthlyCents));
      if (x.logisticsYearCents > 0)
        w.row("Yıllık taşıma ve gümrük", formatEur(x.logisticsYearCents));
      w.row(
        "İlk yıl toplam (tahmini, KDV hariç)",
        x.firstYear.maxCents !== x.firstYear.minCents
          ? `${formatEur(x.firstYear.minCents)} – ${formatEur(x.firstYear.maxCents)}`
          : formatEur(x.firstYear.minCents),
      );
      if (x.capitalNote) w.text(`Sermaye: ${x.capitalNote}`, { size: 8.5, color: MUTE });
      if (x.missing.length)
        w.text(`Toplama dahil değil: ${x.missing.join(", ")}`, { size: 8.5, color: MUTE });
      w.text(`Artıları: ${SCENARIO_NOTES[x.code].pros.join("; ")}`, { size: 8.5 });
      w.text(`Dikkat: ${SCENARIO_NOTES[x.code].cons.join("; ")}`, { size: 8.5, color: MUTE });
    }

    h("Taşıma (Türkiye → Almanya deposu)");
    const f = freightOf(o);
    w.row("Plan", `Yılda ${o.shipmentsPerYear} sevkiyat × ${o.palletsPerShipment} palet`);
    w.row(
      "Nakliye (palet başı)",
      f.perPalletCents === null ? "Nakliyeci teklifiyle belirlenecek" : formatEur(f.perPalletCents),
    );
    w.row(
      "Gümrük müşaviri (sevkiyat başı)",
      f.brokerPerShipmentCents === null
        ? "Teklifle belirlenecek"
        : formatEur(f.brokerPerShipmentCents),
    );
    if (o.transitNote) w.row("Tahmini süre", o.transitNote);

    h("Pazaryeri uygunluğu");
    const reqs = v.offer.marketplaces[0]?.requirements ?? [];
    if (reqs.length) w.text(`Pazaryerlerinin isteyeceği bilgiler: ${reqs.join(" · ")}`);
    const units = v.offer.marketplaces.filter((m) => m.unit);
    if (units.length) {
      for (const m of units) {
        const u = m.unit!;
        w.row(
          `${m.name} (%${m.feePct}) — birim kâr`,
          `${formatEur(u.profitCents, { decimals: true })} (%${u.marginPct})`,
        );
        w.text(
          `Net satış ${formatEur(u.netCents, { decimals: true })} − komisyon ${formatEur(u.feeCents, { decimals: true })} − depo ${formatEur(u.fulfillmentCents, { decimals: true })} − kargo ${formatEur(u.shippingCents, { decimals: true })} − birim maliyet`,
          { size: 8.5, color: MUTE, indent: 12 },
        );
      }
    } else
      w.text(
        "Satış fiyatı ve birim maliyetinizi paylaşırsanız kanal bazında birim kâr hesabını ekleriz.",
        { color: MUTE },
      );
    w.text(
      "Komisyonlar kategoriye göre değişen yaklaşık oranlardır; ödeme ücretleri ve reklam dahil değildir.",
      { size: 8.5, color: MUTE },
    );

    h("Yol haritası");
    v.offer.timeline.forEach((t, i) => w.text(`${i + 1}. ${t.weeks}: ${t.title}`));
    w.text("Süreler tahminidir; noter randevusu ve resmî kurumların işlem süresine bağlıdır.", {
      size: 8.5,
      color: MUTE,
    });
  }

  w.heading("Önemli not");
  w.text(REPORT_DISCLAIMER, { size: 8.5, color: MUTE });
  return doc.save();
}
