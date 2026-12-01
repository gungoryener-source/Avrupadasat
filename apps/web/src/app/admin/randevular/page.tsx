import Link from "next/link";
import { APPOINTMENT_STATUS_LABEL } from "@avrupadasat/core/appointment";
import type { AppointmentStatus } from "@avrupadasat/db";
import { fmtDate } from "@/components/AppShell";
import { Submit } from "@/components/Submit";
import { db } from "@/server/db";
import { requireStaff } from "@/server/session";
import { setAppointmentStatusAction } from "../actions";

export const metadata = { title: "Görüşme talepleri" };

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ durum?: string }>;
}) {
  await requireStaff("lead.read");
  const { durum } = await searchParams;
  const status =
    durum && durum in APPOINTMENT_STATUS_LABEL ? (durum as AppointmentStatus) : undefined;
  const rows = await db().appointment.findMany({
    where: status ? { status } : { status: { in: ["REQUESTED", "CONFIRMED"] } },
    orderBy: [{ preferredOn: "asc" }, { slot: "asc" }],
    take: 200,
  });
  return (
    <>
      <h1>Görüşme talepleri</h1>
      <p className="row" style={{ fontSize: 14 }}>
        <Link href="/admin/randevular" style={{ fontWeight: status ? 400 : 800 }}>
          Açık
        </Link>
        {Object.entries(APPOINTMENT_STATUS_LABEL).map(([k, v]) => (
          <Link key={k} href={`?durum=${k}`} style={{ fontWeight: k === status ? 800 : 400 }}>
            {v}
          </Link>
        ))}
      </p>
      <p className="muted" style={{ fontSize: 13 }}>
        Saatler Almanya saatidir. Onay veya yeni saat önerisini talep edene e-postayla bildirin,
        sonra durumu güncelleyin.
      </p>
      <table className="tbl">
        <thead>
          <tr>
            <th>Gün / saat</th>
            <th>Firma</th>
            <th>Kişi</th>
            <th>Konu</th>
            <th>Durum</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id}>
              <td>
                {fmtDate(a.preferredOn)} {a.slot}
              </td>
              <td>
                {a.leadId ? (
                  <Link href={`/admin/talepler/${a.leadId}`}>{a.company}</Link>
                ) : (
                  a.company
                )}
              </td>
              <td>
                {a.name}
                <br />
                <span className="muted" style={{ fontSize: 12 }}>
                  {a.email} · {a.phone}
                </span>
              </td>
              <td style={{ maxWidth: 260 }}>{a.topic ?? <span className="muted">—</span>}</td>
              <td>
                <span className="tag">{APPOINTMENT_STATUS_LABEL[a.status]}</span>
              </td>
              <td>
                <form action={setAppointmentStatusAction} className="row" style={{ gap: 6 }}>
                  <input type="hidden" name="id" value={a.id} />
                  <select name="status" defaultValue={a.status} aria-label="Durum">
                    {Object.entries(APPOINTMENT_STATUS_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <Submit>Kaydet</Submit>
                </form>
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={6} className="muted">
                Kayıt yok.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}
