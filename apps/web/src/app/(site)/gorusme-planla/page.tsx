import { brand } from "@avrupadasat/core/brand.config";
import { AppointmentForm } from "@/components/site/AppointmentForm";
import { SitePage } from "@/components/site/SiteChrome";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta("/gorusme-planla", {
  title: "Ücretsiz ön görüşme planlayın",
  description: `${brand.name} ile 20 dakikalık ücretsiz ön görüşme: Almanya'da şirket, depo, gümrük ve satış kanallarını Türkçe konuşalım.`,
});

export default function AppointmentPage() {
  return (
    <SitePage>
      <div className="wrap page-head">
        <div className="k">Görüşme</div>
        <h1>Ücretsiz ön görüşme planlayın</h1>
        <p className="lead">
          20 dakikada ürününüzü, hedef kanallarınızı ve Almanya&apos;da satışa geçiş adımlarını
          Türkçe konuşalım. Saati bir iş günü içinde onaylıyoruz.
        </p>
      </div>
      <div className="wrap" style={{ maxWidth: 760, paddingBottom: 40 }}>
        <div className="card">
          <AppointmentForm />
        </div>
        <p className="note">{brand.independenceNotice}</p>
      </div>
    </SitePage>
  );
}
