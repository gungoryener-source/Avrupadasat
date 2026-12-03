import { saveProductAction } from "@/app/catalog-actions";
import { ProductForm } from "@/components/catalog/ProductForm";
import { requireVendor } from "@/server/session";

export const metadata = { title: "Yeni ürün" };

export default async function NewVendorProduct() {
  await requireVendor();
  return (
    <>
      <h1>Yeni ürün</h1>
      <p className="muted">
        Ürün taslak olarak kaydedilir. Sonra görsel ekleyip ekip onayına gönderirsiniz.
      </p>
      <div className="card">
        <ProductForm action={saveProductAction} submitLabel="Taslak olarak kaydet" />
      </div>
    </>
  );
}
