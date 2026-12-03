import Link from "next/link";
import { brand } from "@avrupadasat/core/brand.config";
import { SitePage } from "@/components/site/SiteChrome";
import { VendorApplyForm } from "@/components/site/VendorApplyForm";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta("/tedarikci-ol", {
  title: "Dropship tedarikçisi olun",
  description: `Ürünlerinizi ${brand.name} dropship kataloğuna ekleyin: Almanya'da satış yapan satıcılar ürünlerinizi kendi mağazalarında listeler, siparişi siz gönderirsiniz.`,
});

const STEPS = [
  ["Başvuru", "Firma bilgilerinizi gönderin; ekibimiz iki iş günü içinde inceler."],
  [
    "Hesap ve 2FA",
    "Onaydan sonra e-postadaki bağlantıyla şifrenizi ve iki adımlı doğrulamayı kurarsınız.",
  ],
  [
    "Ürün yükleme",
    "Ürünleri tek tek veya CSV ile toplu yüklersiniz; toptan ve önerilen satış fiyatını siz belirlersiniz.",
  ],
  [
    "Ekip onayı",
    "Görsel, GPSR ve gümrük bilgileri kontrol edildikten sonra ürün katalogda yayına girer.",
  ],
  [
    "Sipariş",
    "Satıcının müşterisi sipariş verince panelinize düşer; kargolayıp takip numarasını girersiniz.",
  ],
] as const;

export default function VendorApplyPage() {
  return (
    <SitePage>
      <div className="wrap page-head">
        <div className="k">Dropshipping</div>
        <h1>Dropship tedarikçisi olun</h1>
        <p className="lead">
          Stok sizde kalsın; Almanya ve Avrupa&apos;da satış yapan satıcılar ürünlerinizi kendi
          kanallarında listelesin. Siparişleri Türkiye&apos;den doğrudan veya Almanya deposundan
          gönderebilirsiniz.
        </p>
      </div>
      <div className="wrap" style={{ maxWidth: 860, paddingBottom: 40 }}>
        <ol className="steps">
          {STEPS.map(([h, p]) => (
            <li key={h}>
              <b>{h}.</b> {p}
            </li>
          ))}
        </ol>
        <div className="card">
          <VendorApplyForm />
        </div>
        <p className="note">
          Başvuru ücretsizdir. Hesabınız onaylanana kadar ürün yayına alınmaz. Zaten hesabınız varsa{" "}
          <Link href="/giris?next=/tedarikci-paneli">giriş yapın</Link>.
        </p>
      </div>
    </SitePage>
  );
}
