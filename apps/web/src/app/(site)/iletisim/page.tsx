import { brand } from "@avrupadasat/core/brand.config";
import { contact, whatsappHref } from "@avrupadasat/core/company.config";
import { LeadForm } from "@/components/LeadForm";
import { SitePage } from "@/components/site/SiteChrome";
import { WhatsAppLink } from "@/components/site/WhatsAppButton";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta("/iletisim", {
  title: "İletişim",
  description: `${brand.name} ile iletişime geçin: e-posta, telefon, WhatsApp ve ücretsiz uygunluk raporu formu.`,
});

export default function ContactPage() {
  const c = contact();
  const wa = whatsappHref(c.whatsapp);
  return (
    <SitePage>
      <div className="wrap page-head">
        <div className="k">İletişim</div>
        <h1>Bize ulaşın</h1>
        <p className="lead">Türkçe danışmanlarımız iş günlerinde aynı gün içinde dönüş yapar.</p>
      </div>
      <div className="wrap g2" style={{ paddingBottom: 40 }}>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>İletişim bilgileri</h2>
          <dl className="contact-list">
            <dt>E-posta</dt>
            <dd>
              <a href={`mailto:${c.email}`}>{c.email}</a>
            </dd>
            {c.phone && (
              <>
                <dt>Telefon</dt>
                <dd>
                  <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`}>{c.phone}</a>
                </dd>
              </>
            )}
            {c.address && (
              <>
                <dt>Adres</dt>
                <dd>
                  <address style={{ fontStyle: "normal" }}>{c.address}</address>
                </dd>
              </>
            )}
          </dl>
          {wa ? (
            <p>
              <WhatsAppLink className="btn" href={wa} place="iletisim">
                WhatsApp&apos;tan yazın
              </WhatsAppLink>
            </p>
          ) : (
            <p className="muted">WhatsApp hattı yakında.</p>
          )}
          <p className="note">{brand.independenceNotice}</p>
        </div>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Ücretsiz rapor / görüşme talebi</h2>
          <LeadForm id="iletisim-formu" />
        </div>
      </div>
    </SitePage>
  );
}
