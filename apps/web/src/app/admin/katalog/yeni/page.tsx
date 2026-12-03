import { saveProductAction } from "@/app/catalog-actions";
import { ProductForm } from "@/components/catalog/ProductForm";
import { db } from "@/server/db";
import { requireStaff } from "@/server/session";
import { VendorPicker } from "./picker";

export const metadata = { title: "Katalog ürünü ekle" };

export default async function NewCatalogProduct({
  searchParams,
}: {
  searchParams: Promise<{ tedarikci?: string }>;
}) {
  await requireStaff("vendor.manage");
  const vendors = await db().vendor.findMany({
    where: { status: { in: ["APPROVED", "APPLIED"] } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const want = (await searchParams).tedarikci;
  const chosen = vendors.find((v) => v.id === want);
  return (
    <>
      <h1>Katalog ürünü ekle</h1>
      {!chosen ? (
        <VendorPicker vendors={vendors} />
      ) : (
        <div className="card">
          <p>
            Tedarikçi: <b>{chosen.name}</b>
          </p>
          <ProductForm
            action={saveProductAction}
            hidden={{ vendorId: chosen.id }}
            submitLabel="Taslak olarak kaydet"
          />
        </div>
      )}
    </>
  );
}
