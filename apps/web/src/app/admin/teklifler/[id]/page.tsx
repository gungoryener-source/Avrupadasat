import Link from "next/link";
import { notFound } from "next/navigation";
import { QUOTE_REJECT_REASONS } from "@avrupadasat/core/contract";
import { formatEur } from "@avrupadasat/core/pricing";
import { Submit } from "@/components/Submit";
import { fmtDate } from "@/components/AppShell";
import { db } from "@/server/db";
import { linesOf, QUOTE_STATUS_LABEL } from "@/server/quotes";
import { requireStaff } from "@/server/session";
import { markQuestionAction } from "../../actions";
import { SendQuote } from "./SendQuote";

export default async function QuoteDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff("lead.read");
  const { id } = await params;
  const q = await db().quote.findUnique({
    where: { id },
    include: { lead: true, contract: true, questions: { orderBy: { askedAt: "asc" } } },
  });
  if (!q) notFound();
  const revisions = q.leadId
    ? await db().quote.findMany({
        where: { leadId: q.leadId },
        orderBy: { revision: "asc" },
        select: { id: true, number: true, revision: true, status: true, createdAt: true },
      })
    : [];
  return (
    <>
      <p>
        <Link href="/admin/teklifler">← Teklifler</Link>
      </p>
      <h1>
        Teklif {q.number} <span className="tag">{QUOTE_STATUS_LABEL[q.status]}</span>
        {q.revision > 1 && <span className="tag">Revizyon {q.revision}</span>}
      </h1>
      <div className="g2">
        <div className="card">
          <p>
            <b>{q.lead?.companyName}</b>
            <br />
            {q.lead?.email}
          </p>
          <table className="tbl">
            <tbody>
              {linesOf(q).map((l) => (
                <tr key={l.code}>
                  <td>{l.description}</td>
                  <td>{l.recurring ? "Aylık" : "Tek sefer"}</td>
                  <td style={{ textAlign: "right" }}>{formatEur(l.quantity * l.unitCents)}</td>
                </tr>
              ))}
              <tr>
                <td colSpan={2}>
                  <b>Tek seferlik</b>
                </td>
                <td style={{ textAlign: "right" }}>
                  <b>{formatEur(q.oneTimeCents)}</b>
                </td>
              </tr>
              <tr>
                <td colSpan={2}>
                  <b>Aylık</b>
                </td>
                <td style={{ textAlign: "right" }}>
                  <b>{formatEur(q.monthlyCents)}</b>
                </td>
              </tr>
            </tbody>
          </table>
          <p className="muted" style={{ fontSize: 13 }}>
            Oluşturma {fmtDate(q.createdAt)} · Geçerlilik {fmtDate(q.validUntil)} · Fiyat listesi{" "}
            {q.priceListVersion}
          </p>
          <a className="btn btn-o btn-sm" href={`/admin/teklifler/${q.id}/pdf`}>
            PDF indir
          </a>
        </div>
        <div className="card">
          {q.status === "ACCEPTED" ? (
            <>
              <h3 style={{ marginTop: 0 }}>Onaylandı</h3>
              <p>
                {q.acceptedByName}
                {q.contract?.signerTitle && ` (${q.contract.signerTitle})`} ·{" "}
                {fmtDate(q.acceptedAt, true)}
                <br />
                <span className="muted">IP: {q.acceptedIp ?? "—"}</span>
              </p>
              {q.contract && (
                <dl className="kv" style={{ fontSize: 13 }}>
                  <dt>Unvan</dt>
                  <dd>{q.contract.legalName ?? "—"}</dd>
                  <dt>Adres</dt>
                  <dd>{q.contract.address ?? "—"}</dd>
                  <dt>Hizmet şartları</dt>
                  <dd className="mono">
                    {q.contract.termsVersion} · {q.contract.termsHash?.slice(0, 12) ?? "—"}
                  </dd>
                  <dt>AVV</dt>
                  <dd className="mono">
                    {q.contract.avvVersion ?? "—"} · {q.contract.avvHash?.slice(0, 12) ?? "—"}
                  </dd>
                  <dt>Yetki beyanı</dt>
                  <dd>{q.contract.authorityStatement ? "Onaylandı" : "Kayıt yok (eski onay)"}</dd>
                </dl>
              )}
              {q.tenantId && <Link href={`/admin/musteriler/${q.tenantId}`}>Müşteri kartı →</Link>}
            </>
          ) : q.status === "REJECTED" ? (
            <>
              <h3 style={{ marginTop: 0 }}>Müşteri reddetti</h3>
              <p>
                {q.rejectedAt && fmtDate(q.rejectedAt, true)} ·{" "}
                {QUOTE_REJECT_REASONS[q.rejectReason as keyof typeof QUOTE_REJECT_REASONS] ??
                  q.rejectReason}
              </p>
              {q.rejectNote && <p className="muted">{q.rejectNote}</p>}
            </>
          ) : q.status === "SUPERSEDED" || q.status === "EXPIRED" ? (
            <p className="muted" style={{ marginTop: 0 }}>
              {q.status === "SUPERSEDED"
                ? "Bu teklifin yerine revizyon açıldı; bağlantısı artık onaylanamaz."
                : "Geçerlilik süresi doldu. Talep sayfasından yeni teklif (revizyon) oluşturun."}
            </p>
          ) : (
            <>
              <h3 style={{ marginTop: 0 }}>Gönderim</h3>
              <p className="muted" style={{ fontSize: 14 }}>
                Müşteriye tahmin edilemez bir bağlantı gönderilir; teklifi o sayfadan inceleyip
                çevrimiçi onaylar.
                {q.sentAt &&
                  ` Son gönderim: ${fmtDate(q.sentAt, true)}. Yeniden gönderim eski bağlantıyı geçersiz kılar.`}
              </p>
              <SendQuote id={q.id} label={q.sentAt ? "Yeniden gönder" : "Müşteriye gönder"} />
            </>
          )}
        </div>
      </div>
      {revisions.length > 1 && (
        <div className="card" style={{ marginTop: 16 }}>
          <h3 style={{ marginTop: 0 }}>Revizyonlar</h3>
          <ol style={{ margin: 0, paddingLeft: 18 }}>
            {revisions.map((r) => (
              <li key={r.id}>
                {r.id === q.id ? (
                  <b>{r.number}</b>
                ) : (
                  <Link href={`/admin/teklifler/${r.id}`}>{r.number}</Link>
                )}{" "}
                · {QUOTE_STATUS_LABEL[r.status]} · {fmtDate(r.createdAt)}
              </li>
            ))}
          </ol>
        </div>
      )}
      {q.questions.length > 0 && (
        <div className="card" style={{ marginTop: 16 }}>
          <h3 style={{ marginTop: 0 }}>Müşteri soruları</h3>
          <p className="muted" style={{ fontSize: 13 }}>
            Yanıtı {q.lead?.email} adresine e-postayla gönderin, sonra yanıtlandı işaretleyin.
          </p>
          {q.questions.map((x) => (
            <div key={x.id} style={{ borderTop: "1px solid var(--line)", padding: "8px 0" }}>
              <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{x.body}</p>
              <p className="muted" style={{ fontSize: 12, margin: "4px 0" }}>
                {fmtDate(x.askedAt, true)}
                {x.answeredAt && ` · yanıtlandı ${fmtDate(x.answeredAt, true)}`}
              </p>
              {!x.answeredAt && (
                <form action={markQuestionAction}>
                  <input type="hidden" name="id" value={x.id} />
                  <input type="hidden" name="quoteId" value={q.id} />
                  <Submit>Yanıtlandı</Submit>
                </form>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
