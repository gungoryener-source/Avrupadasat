import { CATALOG_CSV_COLUMNS } from "@avrupadasat/core/catalog";
import { productCategories } from "@avrupadasat/core/categories";
import { CsvImportForm } from "@/components/catalog/CsvImportForm";
import { requireVendor } from "@/server/session";

export const metadata = { title: "CSV ile ürün yükle" };

export default async function VendorCsv() {
  await requireVendor();
  const sample = [
    CATALOG_CSV_COLUMNS.join(";"),
    "HAVLU-01;Pamuklu banyo havlusu;tekstil;%100 Türk pamuğu, 600 gsm banyo havlusu, 70x140 cm.;Ornek;630260;Ornek Tekstil A.Ş., Denizli, info@ornek.com.tr;;evet;hayır;2;HAVLU-01-BEYAZ;Beyaz;;6,50;19,90;1;120;650",
    "HAVLU-01;;;;;;;;;;;HAVLU-01-GRI;Gri;;6,50;19,90;1;80;650",
  ].join("\n");
  return (
    <>
      <h1>CSV ile ürün yükle</h1>
      <div className="card">
        <p>
          Her satır bir varyanttır; aynı <code>urun_kodu</code> değerine sahip satırlar tek ürünün
          varyantları olur. Ürün bilgileri o ürünün ilk satırından okunur. Mevcut SKU&apos;lar
          güncellenir, yeniler taslak olarak eklenir. Görselleri yüklemeden sonra ürün sayfasından
          ekleyin.
        </p>
        <p className="muted">
          Zorunlu sütunlar: urun_kodu, baslik, sku, toptan_fiyat_eur, satis_fiyati_eur, stok.
          Kategori değerleri: {productCategories.join(", ")}.
        </p>
        <a
          className="btn btn-o btn-sm"
          href={`data:text/csv;charset=utf-8,${encodeURIComponent(`﻿${sample}`)}`}
          download="katalog-ornek.csv"
        >
          Örnek CSV indir
        </a>
      </div>
      <div className="card">
        <CsvImportForm />
      </div>
    </>
  );
}
