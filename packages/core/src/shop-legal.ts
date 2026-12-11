/**
 * D4 — /shop hukuki metin ŞABLONLARI (Almanca). Yayından önce avukat onayı gerekir (CLAUDE.md § 4).
 * Köşeli parantezli kısımlar işletme/hukuk kararıdır ve doldurulmadan mağaza açılmamalıdır.
 * Widerrufsbelehrung ve Muster-Widerrufsformular, EGBGB Anlage 1 ve 2'deki resmi örneklere dayanır
 * (mal satışı, tek teslimat).
 * TODO(verify): avukat — tüm metinler; özellikle iade masrafı, ödeme yöntemleri, VSBG beyanı.
 */
import { brand } from "./brand.config";
import { type Company, companyAddress } from "./company.config";

export const SHOP_LEGAL_REVIEWED = false;

const or = (v: string, ph: string) => v || ph;

export interface LegalSection {
  h: string;
  p: string[];
}

export function seller(c: Company) {
  return {
    name: or(c.name, "[Firmenname]"),
    address: or(companyAddress(c), "[Anschrift]"),
    email: c.email,
    phone: or(c.phone, "[Telefon]"),
    /** İade adresi: depo (WAREHOUSE_ADDRESS); yoksa yer tutucu */
    returnAddress: or((process.env.WAREHOUSE_ADDRESS ?? "").trim(), "[Rücksendeadresse]"),
  };
}

export function widerrufsbelehrung(c: Company): LegalSection[] {
  const s = seller(c);
  return [
    {
      h: "Widerrufsrecht",
      p: [
        "Sie haben das Recht, binnen vierzehn Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen.",
        "Die Widerrufsfrist beträgt vierzehn Tage ab dem Tag, an dem Sie oder ein von Ihnen benannter Dritter, der nicht der Beförderer ist, die Waren in Besitz genommen haben bzw. hat.",
        `Um Ihr Widerrufsrecht auszuüben, müssen Sie uns (${s.name}, ${s.address}, E-Mail: ${s.email}, Telefon: ${s.phone}) mittels einer eindeutigen Erklärung (z. B. ein mit der Post versandter Brief oder E-Mail) über Ihren Entschluss, diesen Vertrag zu widerrufen, informieren. Sie können dafür das beigefügte Muster-Widerrufsformular verwenden, das jedoch nicht vorgeschrieben ist. Sie können eine Rücksendung auch über unser Rücksendeportal anmelden.`,
        "Zur Wahrung der Widerrufsfrist reicht es aus, dass Sie die Mitteilung über die Ausübung des Widerrufsrechts vor Ablauf der Widerrufsfrist absenden.",
      ],
    },
    {
      h: "Folgen des Widerrufs",
      p: [
        "Wenn Sie diesen Vertrag widerrufen, haben wir Ihnen alle Zahlungen, die wir von Ihnen erhalten haben, einschließlich der Lieferkosten (mit Ausnahme der zusätzlichen Kosten, die sich daraus ergeben, dass Sie eine andere Art der Lieferung als die von uns angebotene, günstigste Standardlieferung gewählt haben), unverzüglich und spätestens binnen vierzehn Tagen ab dem Tag zurückzuzahlen, an dem die Mitteilung über Ihren Widerruf dieses Vertrags bei uns eingegangen ist. Für diese Rückzahlung verwenden wir dasselbe Zahlungsmittel, das Sie bei der ursprünglichen Transaktion eingesetzt haben, es sei denn, mit Ihnen wurde ausdrücklich etwas anderes vereinbart; in keinem Fall werden Ihnen wegen dieser Rückzahlung Entgelte berechnet.",
        "Wir können die Rückzahlung verweigern, bis wir die Waren wieder zurückerhalten haben oder bis Sie den Nachweis erbracht haben, dass Sie die Waren zurückgesandt haben, je nachdem, welches der frühere Zeitpunkt ist.",
        `Sie haben die Waren unverzüglich und in jedem Fall spätestens binnen vierzehn Tagen ab dem Tag, an dem Sie uns über den Widerruf dieses Vertrags unterrichten, an ${s.returnAddress} zurückzusenden oder zu übergeben. Die Frist ist gewahrt, wenn Sie die Waren vor Ablauf der Frist von vierzehn Tagen absenden.`,
        "[Kostenregelung Rücksendung: „Sie tragen die unmittelbaren Kosten der Rücksendung der Waren.“ ODER „Wir tragen die Kosten der Rücksendung der Waren.“]",
        "Sie müssen für einen etwaigen Wertverlust der Waren nur aufkommen, wenn dieser Wertverlust auf einen zur Prüfung der Beschaffenheit, Eigenschaften und Funktionsweise der Waren nicht notwendigen Umgang mit ihnen zurückzuführen ist.",
      ],
    },
  ];
}

export function musterWiderrufsformular(c: Company): string[] {
  const s = seller(c);
  return [
    "(Wenn Sie den Vertrag widerrufen wollen, dann füllen Sie bitte dieses Formular aus und senden Sie es zurück.)",
    `An ${s.name}, ${s.address}, E-Mail: ${s.email}:`,
    "Hiermit widerrufe(n) ich/wir (*) den von mir/uns (*) abgeschlossenen Vertrag über den Kauf der folgenden Waren (*)/die Erbringung der folgenden Dienstleistung (*)",
    "Bestellt am (*)/erhalten am (*)",
    "Name des/der Verbraucher(s)",
    "Anschrift des/der Verbraucher(s)",
    "Unterschrift des/der Verbraucher(s) (nur bei Mitteilung auf Papier)",
    "Datum",
    "(*) Unzutreffendes streichen.",
  ];
}

export function agb(c: Company): LegalSection[] {
  const s = seller(c);
  return [
    {
      h: "§ 1 Geltungsbereich und Anbieter",
      p: [
        `Diese Allgemeinen Geschäftsbedingungen gelten für alle Bestellungen von Verbrauchern über den ${brand.name} Shop. Vertragspartner ist ${s.name}, ${s.address}.`,
      ],
    },
    {
      h: "§ 2 Vertragsschluss",
      p: [
        "Die Darstellung der Produkte im Shop stellt kein rechtlich bindendes Angebot dar. Mit Klick auf „Zahlungspflichtig bestellen“ geben Sie eine verbindliche Bestellung ab. Der Kaufvertrag kommt mit unserer Bestellbestätigung per E-Mail zustande, spätestens jedoch mit Versand der Ware. [Zeitpunkt des Vertragsschlusses — prüfen]",
        "Der Vertragstext wird von uns gespeichert; Bestelldaten und diese AGB erhalten Sie per E-Mail. Vertragssprache ist Deutsch.",
      ],
    },
    {
      h: "§ 3 Preise und Versandkosten",
      p: [
        "Alle Preise sind Endpreise in Euro und enthalten die gesetzliche Mehrwertsteuer. Zusätzlich fallen die im Warenkorb und auf der Seite „Versand und Zahlung“ angegebenen Versandkosten an.",
      ],
    },
    {
      h: "§ 4 Lieferung",
      p: [
        "Wir liefern derzeit nur innerhalb Deutschlands. Die Lieferzeit ist beim jeweiligen Artikel angegeben. Artikel mit Versand aus der Türkei können längere Lieferzeiten haben. [Zollabwicklung/Einfuhrumsatzsteuer bei Direktversand — Regelung prüfen]",
      ],
    },
    {
      h: "§ 5 Zahlung",
      p: [
        "Die Zahlung erfolgt über den im Bestellprozess angebotenen Zahlungsdienstleister. [Zahlungsarten]",
      ],
    },
    {
      h: "§ 6 Eigentumsvorbehalt",
      p: ["Die Ware bleibt bis zur vollständigen Bezahlung unser Eigentum."],
    },
    {
      h: "§ 7 Widerrufsrecht",
      p: ["Verbrauchern steht ein Widerrufsrecht nach Maßgabe der Widerrufsbelehrung zu."],
    },
    {
      h: "§ 8 Gewährleistung",
      p: ["Es gilt das gesetzliche Mängelhaftungsrecht."],
    },
    {
      h: "§ 9 Streitbeilegung",
      p: [
        "[Erklärung nach § 36 VSBG: Bereitschaft oder keine Bereitschaft/Verpflichtung zur Teilnahme an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle]",
      ],
    },
  ];
}

export function versandUndZahlung(): LegalSection[] {
  return [
    {
      h: "Versand",
      p: [
        "Wir liefern innerhalb Deutschlands. Die Versandkosten werden im Warenkorb vor Abschluss der Bestellung angezeigt.",
        "Artikel aus unserem Lager in Deutschland: Lieferzeit in der Regel 2–4 Werktage. Artikel mit Direktversand aus der Türkei: Lieferzeit wie beim Artikel angegeben.",
      ],
    },
    { h: "Zahlung", p: ["[Zahlungsarten des Zahlungsdienstleisters]"] },
  ];
}

export function datenschutzShop(c: Company): LegalSection[] {
  const s = seller(c);
  return [
    {
      h: "Verantwortlicher",
      p: [`${s.name}, ${s.address}, E-Mail: ${s.email}`],
    },
    {
      h: "Bestellabwicklung",
      p: [
        "Wir verarbeiten Name, Anschrift, E-Mail-Adresse und ggf. Telefonnummer zur Abwicklung Ihrer Bestellung (Art. 6 Abs. 1 lit. b DSGVO). Die Lieferadresse geben wir an den jeweiligen Versender (unser Lager oder den Hersteller/Lieferanten) und das Versandunternehmen weiter. Zahlungsdaten verarbeitet der Zahlungsdienstleister.",
        "Bestelldaten bewahren wir für die Dauer der gesetzlichen Aufbewahrungsfristen (HGB, AO) auf. Ihre Daten werden verschlüsselt gespeichert.",
      ],
    },
    {
      h: "Ihre Rechte",
      p: [
        "Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch sowie das Recht auf Beschwerde bei einer Aufsichtsbehörde. [Vollständige Datenschutzerklärung — prüfen]",
      ],
    },
  ];
}
