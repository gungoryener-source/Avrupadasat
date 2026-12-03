import { CsvImportForm } from "@/components/catalog/CsvImportForm";
import { db } from "@/server/db";
import { requireStaff } from "@/server/session";

export const metadata = { title: "Katalog CSV yükleme" };

export default async function AdminCatalogCsv() {
  await requireStaff("vendor.manage");
  const vendors = await db().vendor.findMany({
    where: { status: { in: ["APPROVED", "APPLIED"] } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  return (
    <>
      <h1>Katalog CSV yükleme</h1>
      <p className="muted">
        Biçim tedarikçi panelindekiyle aynıdır (örnek dosya: tedarikçi paneli → CSV ile yükle).
        Ürünler seçilen tedarikçi adına taslak olarak eklenir.
      </p>
      <div className="card">
        <CsvImportForm vendors={vendors} />
      </div>
    </>
  );
}
