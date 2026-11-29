import Link from "next/link";
import { notFound } from "next/navigation";
import { ReceiveConsole } from "@/components/panel/ReceiveConsole";
import { PageHeader } from "@/components/panel/ui";
import { receivingState } from "@/server/receiving";
import { requireStaff } from "@/server/session";

export const metadata = { title: "Okutarak mal kabul" };

export default async function ReceivePage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireStaff("shipment.write");
  const { id } = await params;
  const st = await receivingState(s.actor, id);
  if (!st) notFound();
  return (
    <>
      <PageHeader
        title={`Mal kabul · ${st.reference}`}
        crumbs={[
          { href: "/admin/sevkiyatlar", label: "Sevkiyatlar" },
          { href: `/admin/sevkiyatlar/${id}`, label: st.reference },
        ]}
        desc={`${st.tenantName} · Ürünleri okutun, rafı atayın, farkları onaylayıp tamamlayın.`}
      />
      <ReceiveConsole initial={st} />
      <p style={{ marginTop: 16 }}>
        <Link href={`/admin/sevkiyatlar/${id}`}>← Sevkiyat ayrıntısı</Link>
      </p>
    </>
  );
}
