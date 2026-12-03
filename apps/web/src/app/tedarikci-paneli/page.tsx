import Link from "next/link";
import { CATALOG_STATUS_LABEL } from "@avrupadasat/core/catalog";
import { db } from "@/server/db";
import { requireVendor } from "@/server/session";

export const metadata = { title: "Tedarikçi paneli" };

export default async function VendorHome() {
  const s = await requireVendor();
  const [byStatus, lowStock] = await Promise.all([
    db().catalogProduct.groupBy({ by: ["status"], where: { vendorId: s.vendorId }, _count: true }),
    db().catalogVariant.count({
      where: {
        active: true,
        stock: { lte: 3 },
        product: { vendorId: s.vendorId, status: "APPROVED" },
      },
    }),
  ]);
  const count = (k: keyof typeof CATALOG_STATUS_LABEL) =>
    byStatus.find((b) => b.status === k)?._count ?? 0;
  const total = byStatus.reduce((a, b) => a + b._count, 0);
  return (
    <>
      <h1>Hoş geldiniz</h1>
      <div className="kpis">
        {(["APPROVED", "PENDING", "REJECTED", "DRAFT"] as const).map((k) => (
          <Link key={k} href={`/tedarikci-paneli/urunler?durum=${k}`} className="kpi">
            <span className="l">{CATALOG_STATUS_LABEL[k]}</span>
            <span className="v">{count(k)}</span>
          </Link>
        ))}
        <div className="kpi">
          <span className="l">Stoku azalan varyant (≤ 3)</span>
          <span className="v">{lowStock}</span>
        </div>
      </div>
      {total === 0 ? (
        <div className="card">
          <h2>İlk ürününüzü ekleyin</h2>
          <p>
            Ürünü tek tek ekleyebilir veya CSV ile toplu yükleyebilirsiniz. Görsel ekleyip onaya
            gönderdiğiniz ürünler ekip kontrolünden sonra katalogda yayına girer.
          </p>
          <p>
            <Link className="btn" href="/tedarikci-paneli/urunler/yeni">
              Ürün ekle
            </Link>{" "}
            <Link className="btn btn-o" href="/tedarikci-paneli/toplu-yukle">
              CSV ile yükle
            </Link>
          </p>
        </div>
      ) : (
        count("REJECTED") > 0 && (
          <p className="alert-info">
            {count("REJECTED")} üründe ekip düzeltme istedi.{" "}
            <Link href="/tedarikci-paneli/urunler?durum=REJECTED">Ürünleri görün</Link>
          </p>
        )
      )}
    </>
  );
}
