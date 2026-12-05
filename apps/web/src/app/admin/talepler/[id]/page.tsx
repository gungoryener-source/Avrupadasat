import { PACKAGE_LABEL } from "@/server/labels";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LEAD_CHANNEL_LABEL, LEAD_EXPORT_STATUS_LABEL, leadProfile } from "@avrupadasat/core";
import { formatEur, vatRegistrationService } from "@avrupadasat/core/pricing";
import { fmtDate } from "@/components/AppShell";
import { Submit } from "@/components/Submit";
import { nowMs } from "@/server/clock";
import { db } from "@/server/db";
import { LEAD_STATUS_LABEL } from "@/server/leads";
import { QUOTE_STATUS_LABEL } from "@/server/quotes";
import { requireStaff } from "@/server/session";
import { formatDuration, LEAD_STAGE_LABEL, LOST_REASONS, reportSla } from "@avrupadasat/core/sales";
import { assignLeadAction, createQuoteAction, updateLeadAction } from "../../actions";
import { SlaBadge } from "@/components/SlaBadge";

export default async function LeadDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ hata?: string }>;
}) {
  await requireStaff("lead.read");
  const { id } = await params;
  const { hata } = await searchParams;
  const lead = await db().lead.findUnique({
    where: { id },
    include: {
      quotes: { orderBy: { createdAt: "desc" } },
      reports: { orderBy: { version: "desc" } },
      stageChanges: { orderBy: { at: "asc" } },
    },
  });
  if (!lead) notFound();
  const staff = await db().user.findMany({
    where: { staffRole: { not: null }, disabledAt: null },
    select: { id: true, name: true, email: true },
    orderBy: { name: "asc" },
  });
  const actorIds = [...new Set(lead.stageChanges.map((c) => c.actorUserId).filter(Boolean))];
  const actors = new Map(
    (
      await db().user.findMany({
        where: { id: { in: actorIds as string[] } },
        select: { id: true, name: true, email: true },
      })
    ).map((u) => [u.id, u.name ?? u.email]),
  );
  const now = nowMs();
  const sla = reportSla(lead.status, lead.reportDueAt, new Date(now));
  const attr = lead.attribution as Record<string, string>;
  const parsedProfile = leadProfile.safeParse(lead.profile);
  const profile = parsedProfile.success ? parsedProfile.data : {};
  return (
    <>
      <p>
        <Link href="/admin/talepler">← Talepler</Link>
      </p>
      <h1>{lead.companyName}</h1>
      {hata && (
        <p className="alert-err" role="alert">
          {hata}
        </p>
      )}
      <p className="row" style={{ fontSize: 14, gap: 12 }}>
        <span className="tag">{LEAD_STAGE_LABEL[lead.status]}</span>
        <span className="muted">
          Bu aşamada: {formatDuration(now - lead.stageChangedAt.getTime())}
        </span>
        <SlaBadge state={sla.state} hoursLeft={sla.hoursLeft} />
      </p>
      <div className="g2">
        <div className="card">
          <h3>İletişim</h3>
          <p>
            {profile.contactName && (
              <>
                <b>{profile.contactName}</b>
                <br />
              </>
            )}
            {lead.email}
            <br />
            {lead.phone}
          </p>
          {(profile.city ||
            profile.website ||
            profile.product ||
            profile.gtip ||
            profile.channels?.length ||
            profile.exportStatus) && (
            <dl className="lead-profile" style={{ fontSize: 14, display: "grid", gap: 6 }}>
              {profile.city && (
                <div>
                  <dt className="muted">Şehir</dt>
                  <dd style={{ margin: 0 }}>{profile.city}</dd>
                </div>
              )}
              {profile.website && (
                <div>
                  <dt className="muted">Web sitesi</dt>
                  <dd style={{ margin: 0 }}>{profile.website}</dd>
                </div>
              )}
              {(profile.product || profile.gtip) && (
                <div>
                  <dt className="muted">Ürün / GTİP</dt>
                  <dd style={{ margin: 0 }}>
                    {[profile.product, profile.gtip].filter(Boolean).join(" · ")}
                  </dd>
                </div>
              )}
              {profile.channels && profile.channels.length > 0 && (
                <div>
                  <dt className="muted">Hedef kanallar</dt>
                  <dd style={{ margin: 0 }}>
                    {profile.channels.map((c) => LEAD_CHANNEL_LABEL[c]).join(", ")}
                  </dd>
                </div>
              )}
              {profile.exportStatus && (
                <div>
                  <dt className="muted">İhracat durumu</dt>
                  <dd style={{ margin: 0 }}>{LEAD_EXPORT_STATUS_LABEL[profile.exportStatus]}</dd>
                </div>
              )}
            </dl>
          )}
          <p className="muted" style={{ fontSize: 13 }}>
            Kategori: {lead.category} · {fmtDate(lead.createdAt, true)}
            <br />
            KVKK onayı: {lead.consentKvkk ? "var" : "yok"} · Pazarlama izni:{" "}
            {lead.marketingConsent ? "var" : "yok"}
          </p>
          {Object.keys(attr).length > 0 && (
            <p className="mono" style={{ fontSize: 12 }}>
              {Object.entries(attr)
                .map(([k, v]) => `${k}=${v}`)
                .join(" · ")}
            </p>
          )}
          {lead.tenantId && (
            <p>
              <Link href={`/admin/musteriler/${lead.tenantId}`}>Müşteri kartına git →</Link>
            </p>
          )}
        </div>
        <form action={updateLeadAction} className="card form">
          <h3 style={{ margin: 0 }}>Durum ve notlar</h3>
          <input type="hidden" name="id" value={lead.id} />
          <div className="field">
            <label htmlFor="status">Durum</label>
            <select id="status" name="status" defaultValue={lead.status}>
              {Object.entries(LEAD_STATUS_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="lostReason">Kaybedilme nedeni (Kaybedildi için zorunlu)</label>
            <select id="lostReason" name="lostReason" defaultValue={lead.lostReason ?? ""}>
              <option value="">—</option>
              {Object.entries(LOST_REASONS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="lostNote">Kayıp açıklaması (isteğe bağlı)</label>
            <input
              id="lostNote"
              name="lostNote"
              maxLength={1000}
              defaultValue={lead.lostNote ?? ""}
            />
          </div>
          <div className="field">
            <label htmlFor="notes">Notlar (ön değerlendirme)</label>
            <textarea id="notes" name="notes" rows={5} defaultValue={lead.notes ?? ""} />
          </div>
          <Submit>Kaydet</Submit>
        </form>
      </div>

      <div className="g2" style={{ marginTop: 18 }}>
        <form action={assignLeadAction} className="card inline-form">
          <input type="hidden" name="id" value={lead.id} />
          <div className="field">
            <label htmlFor="assigneeId">Sorumlu</label>
            <select id="assigneeId" name="assigneeId" defaultValue={lead.assigneeId ?? ""}>
              <option value="">Atanmadı</option>
              {staff.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name ?? u.email}
                </option>
              ))}
            </select>
          </div>
          <Submit>Ata</Submit>
        </form>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Aşama geçmişi</h3>
          <ol style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>
            {lead.stageChanges.map((c) => (
              <li key={c.id}>
                {LEAD_STAGE_LABEL[c.toStatus]} · {fmtDate(c.at, true)}
                {c.actorUserId && <span className="muted"> · {actors.get(c.actorUserId)}</span>}
              </li>
            ))}
          </ol>
        </div>
      </div>

      <h2 style={{ marginTop: 28 }}>Uygunluk raporu</h2>
      <div className="card">
        {lead.reports.length === 0 ? (
          <p className="muted" style={{ marginTop: 0 }}>
            Henüz rapor yok. Talep formundaki yanıtlardan bir taslak hazırlanır.
          </p>
        ) : (
          <ul style={{ marginTop: 0, paddingLeft: 18 }}>
            {lead.reports.map((r) => (
              <li key={r.id}>
                Sürüm {r.version} ·{" "}
                {r.status === "DRAFT"
                  ? "Taslak"
                  : `Gönderildi ${r.sentAt ? fmtDate(r.sentAt, true) : ""}${r.viewedAt ? " · müşteri açtı" : ""}`}{" "}
                ·{" "}
                <a
                  href={`/admin/talepler/${lead.id}/rapor/pdf?surum=${r.version}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  PDF
                </a>
              </li>
            ))}
          </ul>
        )}
        <Link href={`/admin/talepler/${lead.id}/rapor`}>
          {lead.reports[0]?.status === "DRAFT"
            ? "Taslağı düzenle →"
            : lead.reports.length
              ? "Raporu görüntüle →"
              : "Raporu hazırla →"}
        </Link>
      </div>

      <h2 style={{ marginTop: 28 }}>Teklifler</h2>
      {lead.quotes.length > 0 && (
        <table className="tbl" style={{ marginBottom: 18 }}>
          <tbody>
            {lead.quotes.map((q) => (
              <tr key={q.id}>
                <td>
                  <Link href={`/admin/teklifler/${q.id}`}>{q.number}</Link>
                </td>
                <td>{PACKAGE_LABEL[q.packageCode]}</td>
                <td>
                  {formatEur(q.oneTimeCents)} + {formatEur(q.monthlyCents)}/ay
                </td>
                <td>
                  <span className="tag">{QUOTE_STATUS_LABEL[q.status]}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {lead.status !== "WON" && (
        <form action={createQuoteAction} className="card inline-form">
          <input type="hidden" name="leadId" value={lead.id} />
          <div className="field">
            <label htmlFor="packageCode">Paket</label>
            <select id="packageCode" name="packageCode" defaultValue="PAZARA_GIRIS">
              <option value="BASLANGIC">Başlangıç</option>
              <option value="OPERASYON">Operasyon</option>
              <option value="PAZARA_GIRIS">Pazara Giriş</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="companyForm">Şirket</label>
            <select id="companyForm" name="companyForm" defaultValue="UG">
              <option value="UG">UG</option>
              <option value="GMBH">GmbH</option>
              <option value="NONE">Kuruluş yok (Türk firmasıyla)</option>
              <option value="VAT" disabled={vatRegistrationService.oneTimeCents === null}>
                Kuruluş yok + Alman vergi kaydı
                {vatRegistrationService.oneTimeCents === null &&
                  " (fiyat listesinde tanımlı değil)"}
              </option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="pallets">Tahmini palet</label>
            <input
              id="pallets"
              name="pallets"
              type="number"
              min={0}
              defaultValue={10}
              style={{ width: 110 }}
            />
          </div>
          <Submit>
            {lead.quotes.some((q) => q.status === "DRAFT" || q.status === "SENT")
              ? "Revize teklif oluştur"
              : "Teklif oluştur"}
          </Submit>
        </form>
      )}
    </>
  );
}
