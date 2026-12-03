import { formatEur } from "@avrupadasat/core/pricing";
import { ReconView } from "@/components/catalog/ReconView";
import { reconciliation } from "@/server/catalog-seller";
import { requireVendor } from "@/server/session";

export const metadata = { title: "Mutabakat" };

export default async function VendorRecon({
  searchParams,
}: {
  searchParams: Promise<{ ay?: string }>;
}) {
  const s = await requireVendor();
  const ym = (await searchParams).ay ?? new Date().toISOString().slice(0, 7);
  const rows = await reconciliation(ym, { vendorId: s.vendorId });
  return (
    <ReconView
      title="Aylık mutabakat"
      intro={`Ay içinde kargoladığınız siparişler, satıcı bazında. Ödemeyi satıcılar size doğrudan yapar; bu rapor yalnız kayıt amaçlıdır. Toplam: ${formatEur(
        rows.reduce((a, r) => a + r.valueCents, 0),
        { decimals: true },
      )}`}
      ym={ym}
      rows={rows}
      show="seller"
      csvHref={`/api/mutabakat?ay=${ym}`}
    />
  );
}
