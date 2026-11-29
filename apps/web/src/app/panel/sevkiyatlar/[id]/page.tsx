import Link from "next/link";
import { notFound } from "next/navigation";
import { forTenant } from "@avrupadasat/db";
import { ShipmentDetail } from "@/components/ShipmentDetail";
import { db } from "@/server/db";
import { DOC_KIND_LABEL, missingDocs } from "@/server/documents";
import { requireClient } from "@/server/session";
import { UploadForm } from "../../forms";

export default async function ShipmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ belge?: string }>;
}) {
  const s = await requireClient("shipment.read");
  const { id } = await params;
  const sh = await forTenant(db(), s.actor.tenantId).shipment.findFirst({
    where: { id },
    include: {
      events: { orderBy: { at: "asc" } },
      lines: { orderBy: { sku: "asc" } },
      documents: { where: { internal: false }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!sh) notFound();
  const miss = missingDocs(sh.documents.map((d) => d.kind));
  const want = (await searchParams).belge;
  const kind = want && want in DOC_KIND_LABEL ? want : (miss[0] ?? "DIGER");
  return (
    <>
      <p>
        <Link href="/panel/sevkiyatlar">← Sevkiyatlar</Link>
      </p>
      <h1>Sevkiyat {sh.reference}</h1>
      {sh.lines.length > 0 && sh.stage !== "DEPO_KABUL" && (
        <p>
          <Link className="btn btn-o btn-sm" href={`/panel/stok/etiketler?sevkiyat=${sh.id}`}>
            Bu sevkiyatın ürün etiketlerini bas
          </Link>
        </p>
      )}
      <ShipmentDetail
        s={sh}
        userId={s.userId}
        uploadHref={(k) => `/panel/sevkiyatlar/${sh.id}?belge=${k}#yukle`}
      />
      <div className="card" id="yukle" style={{ marginTop: 18, scrollMarginTop: 80 }}>
        <h2 style={{ marginTop: 0, fontSize: 19 }}>Belge yükle</h2>
        <UploadForm key={kind} shipmentId={sh.id} defaultKind={kind} />
      </div>
    </>
  );
}
