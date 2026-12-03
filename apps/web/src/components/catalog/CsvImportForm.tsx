"use client";
import { useActionState } from "react";
import { importCatalogCsvAction, type ImportState } from "@/app/catalog-actions";
import { Submit } from "@/components/Submit";

export function CsvImportForm({ vendors }: { vendors?: { id: string; name: string }[] }) {
  const [state, action] = useActionState<ImportState, FormData>(importCatalogCsvAction, undefined);
  return (
    <form action={action} className="form" id="csv-formu">
      {state && "error" in state && <p className="alert-err">{state.error}</p>}
      {state && "created" in state && (
        <div className={state.errors.length ? "alert-info" : "alert-ok"} role="status">
          <b>
            {state.created} yeni ürün taslak olarak eklendi, {state.updated} ürün güncellendi.
          </b>
          {state.errors.length > 0 && (
            <>
              <br />
              Atlanan ürünler:
              <ul>
                {state.errors.slice(0, 50).map((e, i) => (
                  <li key={i}>
                    {e.row > 0 ? `Satır ${e.row}: ` : ""}
                    {e.message}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      {vendors && (
        <div className="field">
          <label htmlFor="csv-vendor">Tedarikçi</label>
          <select id="csv-vendor" name="vendorId" required defaultValue="">
            <option value="" disabled>
              Seçin
            </option>
            {vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="field">
        <label htmlFor="csv-file">CSV dosyası (; veya , ayraçlı, UTF-8)</label>
        <input id="csv-file" name="file" type="file" accept=".csv,text/csv" required />
      </div>
      <Submit pendingText="Yükleniyor…">Yükle</Submit>
    </form>
  );
}
