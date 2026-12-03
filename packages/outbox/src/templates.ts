/** Türkçe e-posta şablonları: her e-posta düz metin + HTML. Kullanıcı verisi HTML'e kaçışlanarak girer. */
import { brand } from "@avrupadasat/core/brand.config";
import { company } from "@avrupadasat/core/company.config";
import { musterWiderrufsformular, seller, widerrufsbelehrung } from "@avrupadasat/core/shop-legal";

export interface Mail {
  subject: string;
  text: string;
  html: string;
}

export function esc(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

interface Block {
  title: string;
  paragraphs: string[];
  button?: { label: string; href: string };
  note?: string;
}

function layout(subject: string, b: Block): Mail {
  const text = [
    b.title,
    "",
    ...b.paragraphs,
    ...(b.button ? ["", `${b.button.label}: ${b.button.href}`] : []),
    ...(b.note ? ["", b.note] : []),
    "",
    "—",
    `${brand.name} · ${brand.contact.email}`,
    brand.independenceNotice,
  ].join("\n");
  const html = `<!doctype html><html lang="tr"><body style="margin:0;background:#f5f7fb;font-family:Segoe UI,Roboto,Arial,sans-serif;color:#0b1324">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #e5e8ef;border-radius:14px">
<tr><td style="padding:22px 26px 0"><span style="display:inline-block;background:#c8102e;color:#fff;font-weight:800;border-radius:8px;padding:6px 8px;font-size:12px">${esc(brand.monogram)}</span>
<b style="font-size:17px;margin-left:8px">${esc(brand.nameParts[0])}<span style="color:#c8102e">${esc(brand.nameParts[1])}</span></b></td></tr>
<tr><td style="padding:18px 26px 6px"><h1 style="font-size:20px;margin:0 0 12px">${esc(b.title)}</h1>
${b.paragraphs.map((p) => `<p style="font-size:15px;line-height:1.55;margin:0 0 12px">${esc(p)}</p>`).join("")}
${b.button ? `<p style="margin:18px 0"><a href="${esc(b.button.href)}" style="background:#c8102e;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px;display:inline-block">${esc(b.button.label)}</a></p>` : ""}
${b.note ? `<p style="font-size:13px;color:#5b6478;margin:12px 0">${esc(b.note)}</p>` : ""}
</td></tr>
<tr><td style="padding:14px 26px 22px;border-top:1px solid #e5e8ef;font-size:12px;color:#5b6478">${esc(brand.name)} · ${esc(brand.contact.email)}<br>${esc(brand.independenceNotice)}</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}

/** Almanca alıcı e-postaları (/shop): Türkçe kurumsal alt bilgi yerine satıcı bilgileri */
function layoutDe(subject: string, b: Block & { appendix?: { h: string; p: string[] }[] }): Mail {
  const s = seller(company());
  const appendix = b.appendix ?? [];
  const text = [
    b.title,
    "",
    ...b.paragraphs,
    ...(b.button ? ["", `${b.button.label}: ${b.button.href}`] : []),
    ...(b.note ? ["", b.note] : []),
    ...appendix.flatMap((a) => ["", a.h.toUpperCase(), ...a.p]),
    "",
    "—",
    `${s.name} · ${s.address} · ${s.email}`,
  ].join("\n");
  const ps = (arr: string[]) =>
    arr.map((p) => `<p style="margin:0 0 10px;line-height:1.5">${esc(p)}</p>`).join("");
  const html = `<!doctype html><html lang="de"><body style="margin:0;background:#f5f7fb;font-family:Segoe UI,Roboto,Arial,sans-serif;color:#0b1324">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #e5e8ef;border-radius:14px">
<tr><td style="padding:22px 26px"><b style="font-size:17px">${esc(brand.name)} Shop</b>
<h1 style="font-size:20px;margin:16px 0 12px">${esc(b.title)}</h1>${ps(b.paragraphs)}
${b.button ? `<p style="margin:18px 0"><a href="${esc(b.button.href)}" style="background:#c8102e;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:600">${esc(b.button.label)}</a></p>` : ""}
${b.note ? `<p style="color:#5b6478;font-size:13px">${esc(b.note)}</p>` : ""}
${appendix.map((a) => `<h2 style="font-size:15px;margin:20px 0 8px">${esc(a.h)}</h2>${ps(a.p)}`).join("")}
<p style="color:#5b6478;font-size:12px;border-top:1px solid #e5e8ef;padding-top:12px">${esc(s.name)} · ${esc(s.address)} · ${esc(s.email)}</p>
</td></tr></table></td></tr></table></body></html>`;
  return { subject, text, html };
}

export const templates = {
  shopConfirmed: (number: string, link: string, appUrl: string) =>
    layoutDe(`Bestellbestätigung ${number}`, {
      title: "Vielen Dank für Ihre Bestellung",
      paragraphs: [
        `Ihre Zahlung ist eingegangen und Ihre Bestellung ${number} wird bearbeitet. Über den folgenden Link sehen Sie die Bestelldetails, den Lieferstatus und Ihre Rechnung.`,
        `AGB: ${appUrl}/shop/agb · Rücksendung: ${appUrl}/retoure`,
      ],
      button: { label: "Bestellung ansehen", href: link },
      note: "Bitte bewahren Sie diese E-Mail auf. Sie enthält die Widerrufsbelehrung und das Muster-Widerrufsformular.",
      appendix: [
        ...widerrufsbelehrung(company()).map((x) => ({ h: x.h, p: x.p })),
        { h: "Muster-Widerrufsformular", p: musterWiderrufsformular(company()) },
      ],
    }),
  shopShipped: (number: string, carrier: string, trackingNo: string, link: string) =>
    layoutDe(`Ihre Bestellung ${number} ist unterwegs`, {
      title: "Ihre Bestellung wurde versandt",
      paragraphs: [`Versanddienstleister: ${carrier}`, `Sendungsnummer: ${trackingNo}`],
      button: { label: "Bestellung ansehen", href: link },
    }),

  invite: (link: string) =>
    layout("Müşteri panelinize davet edildiniz", {
      title: "Panelinize hoş geldiniz",
      paragraphs: [
        `${brand.name} müşteri paneline davet edildiniz. Aşağıdaki bağlantıdan şifrenizi belirleyerek giriş yapabilirsiniz.`,
      ],
      button: { label: "Şifremi belirle", href: link },
      note: "Bağlantı 72 saat geçerlidir ve yalnız bir kez kullanılabilir. Bu daveti beklemiyorsanız e-postayı yok sayın.",
    }),
  vendorInvite: (link: string) =>
    layout("Tedarikçi hesabınız onaylandı", {
      title: "Tedarikçi panelinize hoş geldiniz",
      paragraphs: [
        `${brand.name} dropship tedarikçi başvurunuz onaylandı. Aşağıdaki bağlantıdan şifrenizi belirleyip iki adımlı doğrulamayı kurduktan sonra ürünlerinizi yükleyebilirsiniz.`,
      ],
      button: { label: "Şifremi belirle", href: link },
      note: "Bağlantı 72 saat geçerlidir ve yalnız bir kez kullanılabilir. Bu e-postayı beklemiyorsanız yok sayın.",
    }),
  reset: (link: string) =>
    layout("Şifre sıfırlama bağlantınız", {
      title: "Şifrenizi sıfırlayın",
      paragraphs: ["Hesabınız için şifre sıfırlama istendi."],
      button: { label: "Yeni şifre belirle", href: link },
      note: "Bağlantı 1 saat geçerlidir. Bu isteği siz yapmadıysanız e-postayı yok sayın; şifreniz değişmez.",
    }),
  quote: (number: string, link: string) =>
    layout(`Teklifiniz hazır: ${number}`, {
      title: "Teklifiniz hazır",
      paragraphs: [
        `${number} numaralı teklifinizi aşağıdaki bağlantıdan inceleyebilir, PDF olarak indirebilir ve çevrimiçi onaylayabilirsiniz.`,
      ],
      button: { label: "Teklifi görüntüle", href: link },
      note: "Bu bağlantı size özeldir; lütfen başkalarıyla paylaşmayın.",
    }),
  report: (company: string, link: string, validUntil: string) =>
    layout("Avrupa Uygunluk Raporunuz hazır", {
      title: "Uygunluk raporunuz hazır",
      paragraphs: [
        `Merhaba, ${company} için hazırladığımız Avrupa Uygunluk Raporu'nu aşağıdaki bağlantıdan inceleyebilir ve PDF olarak indirebilirsiniz.`,
        "Raporda uyum kontrol listesi, tahmini gümrük ve ithalat KDV'si, şirket modeli, satış kanalı önerisi ve aylık maliyet tahmini yer alıyor.",
        "Raporla ilgili sorularınız için bu e-postayı yanıtlayabilir veya rapor sayfasından görüşme talep edebilirsiniz.",
      ],
      button: { label: "Raporu görüntüle", href: link },
      note: `Bağlantı ${validUntil} tarihine kadar geçerlidir ve size özeldir. Rapor ön bilgilendirmedir; hukuki veya vergisel danışmanlık değildir.`,
    }),
  contractSigned: (
    number: string,
    company: string,
    signer: string,
    signedAt: string,
    versions: string,
    link: string,
  ) =>
    layout(`Sözleşme onay kopyanız: ${number}`, {
      title: "Teklifiniz onaylandı",
      paragraphs: [
        `${company} adına ${signer} tarafından ${signedAt} tarihinde ${number} numaralı teklif çevrimiçi onaylandı.`,
        `Kabul edilen belgeler: ${versions}. Onay zamanı ve IP adresi sözleşme kaydı olarak saklanır.`,
        "Teklifin onaylı PDF'ini aşağıdaki bağlantıdan indirebilirsiniz. Müşteri paneli davetiniz ayrı bir e-postayla gelir.",
      ],
      button: { label: "Onaylı teklifi görüntüle", href: link },
      note: "Bu onayı siz yapmadıysanız lütfen hemen bu e-postayı yanıtlayın.",
    }),
  followUp: (
    kind: "report" | "quote",
    step: number,
    company: string,
    meet: string,
    unsub: string,
  ) => {
    const report = kind === "report";
    const subject = report
      ? step === 1
        ? "Uygunluk raporunuzla ilgili sorunuz var mı?"
        : step === 2
          ? "Avrupa'da satışa geçiş: sonraki adımlar"
          : "Uygunluk raporunuz hâlâ elinizde mi?"
      : step === 1
        ? "Teklifimizle ilgili sorularınızı yanıtlayalım"
        : step === 2
          ? "Teklifiniz hakkında kısa bir hatırlatma"
          : "Teklifinizle ilgili son hatırlatma";
    return layout(subject, {
      title: subject,
      paragraphs: [
        `Merhaba, ${company} için gönderdiğimiz ${report ? "Avrupa Uygunluk Raporu" : "teklif"} hakkında aklınıza takılanları konuşmak isteriz.`,
        report
          ? "Rapordaki kontrol listesini, maliyet tahminini veya şirket modelini birlikte gözden geçirmek için 20 dakikalık ücretsiz bir görüşme planlayabilirsiniz."
          : "Kapsam, fiyat veya başlangıç tarihiyle ilgili sorularınızı teklif sayfasından iletebilir ya da görüşme planlayabilirsiniz. Teklif bağlantısı ilk e-postamızda yer alıyor.",
        "Bu e-postayı yanıtlayarak da bize ulaşabilirsiniz.",
      ],
      button: { label: "Görüşme planla", href: meet },
      note: `Bu hatırlatmaları almak istemiyorsanız: ${unsub}`,
    });
  },
  quoteExpiry: (company: string, number: string, validUntil: string, unsub: string) =>
    layout(`Teklifinizin geçerliliği doluyor: ${number}`, {
      title: "Teklifinizin geçerliliği doluyor",
      paragraphs: [
        `Merhaba, ${company} için gönderdiğimiz ${number} numaralı teklif ${validUntil} tarihine kadar geçerlidir.`,
        "Teklifi ilk e-postamızdaki bağlantıdan inceleyip onaylayabilirsiniz. Süre dolduktan sonra güncel bir teklif hazırlayabiliriz.",
      ],
      note: `Bu hatırlatmaları almak istemiyorsanız: ${unsub}`,
    }),
  appointmentRequested: (name: string, company: string, when: string) =>
    layout("Görüşme talebiniz alındı", {
      title: "Görüşme talebiniz alındı",
      paragraphs: [
        `Merhaba ${name}, ${company} için ${when} (Almanya saati) tercihli ön görüşme talebinizi aldık.`,
        "Ekibimiz saati bir iş günü içinde onaylayacak veya size uygun başka bir saat önerecek.",
      ],
      note: "Takviminize eklemek için talep sonrası sayfadaki .ics dosyasını kullanabilirsiniz.",
    }),
  dropshipOrder: (supplier: string, lines: number, dueBy: string, link: string) =>
    layout("Yeni gönderim siparişi", {
      title: "Yeni gönderim siparişi",
      paragraphs: [
        `Merhaba ${supplier}, alıcıya doğrudan gönderilmesi gereken yeni bir sipariş var (${lines} ürün satırı).`,
        `Lütfen ${dueBy} tarihine kadar gönderip takip numarasını portala girin. Alıcı adresi ve gümrük notu portaldadır.`,
      ],
      button: { label: "Tedarikçi portalını aç", href: link },
      note: "Bu bağlantı size özeldir; başkalarıyla paylaşmayın.",
    }),
  leadReceived: (company: string) =>
    layout("Talebiniz alındı", {
      title: "Uygunluk raporu talebiniz alındı",
      paragraphs: [
        `Merhaba, ${company} için Avrupa uygunluk raporu talebinizi aldık. Raporunuz 48 saat içinde bu e-posta adresine gönderilecek.`,
        "Sorunuz olursa bu e-postayı yanıtlayabilirsiniz.",
      ],
    }),
  registration: (stepLabel: string, statusLabel: string, note: string | undefined, panel: string) =>
    layout(`Kayıt adımı güncellendi: ${stepLabel}`, {
      title: "Şirket kuruluşu güncellemesi",
      paragraphs: [`${stepLabel}: ${statusLabel}.`, ...(note ? [`Not: ${note}`] : [])],
      button: { label: "Panelde görüntüle", href: panel },
    }),
  shipment: (stageLabel: string, panel: string) =>
    layout(`Sevkiyat güncellemesi: ${stageLabel}`, {
      title: "Sevkiyatınızda yeni aşama",
      paragraphs: [`Sevkiyatınız şu aşamaya geldi: ${stageLabel}.`],
      button: { label: "Sevkiyatı görüntüle", href: panel },
    }),
  invoice: (number: string, gross: string, panel: string) =>
    layout(`Yeni fatura: ${number}`, {
      title: "Faturanız kesildi",
      paragraphs: [
        `${number} numaralı faturanız oluşturuldu. Toplam: ${gross}.`,
        "Faturayı panelinizden PDF olarak indirebilirsiniz.",
      ],
      button: { label: "Faturalarım", href: panel },
    }),
  /** Vadesi geçen fatura: 1 nazik hatırlatma, 2 birinci ihtar, 3 ikinci (son) ihtar */
  invoiceReminder: (number: string, gross: string, level: number, days: number, panel: string) =>
    layout(
      level === 1
        ? `Ödeme hatırlatması: ${number}`
        : `${level === 2 ? "1." : "2."} ihtar: ${number}`,
      {
        title: level === 1 ? "Ödemeniz henüz ulaşmadı" : "Faturanız hâlâ ödenmedi",
        paragraphs: [
          `${number} numaralı faturanızın (${gross}) vadesi ${days} gün önce doldu.`,
          level === 1
            ? "Ödemeyi yaptıysanız bu e-postayı dikkate almayın. Banka bilgileri ve ödeme açıklaması panelinizde."
            : level === 2
              ? "Lütfen ödemeyi 7 gün içinde yapın. Sorun varsa finans ekibimize yazın; birlikte çözüm bulalım."
              : "Bu son hatırlatmadır. Ödeme yapılmazsa yeni sevkiyat kabulü durdurulabilir. Depodaki siparişleriniz gönderilmeye devam eder.",
        ],
        button: { label: "Faturalarım", href: panel },
      },
    ),
  /** Panel kullanıcısına uygulama içi bildirimin e-posta kopyası (belge, destek, görev…) */
  notice: (subject: string, lines: string[], link: string) =>
    layout(subject, {
      title: subject,
      paragraphs: lines,
      button: { label: "Panelde görüntüle", href: link },
      note: "Bu e-posta, panelinizdeki bildirimin kopyasıdır.",
    }),
  ops: (subject: string, lines: string[], panel: string) =>
    layout(`[Ekip] ${subject}`, {
      title: subject,
      paragraphs: lines,
      button: { label: "Ekip paneli", href: panel },
    }),
};
