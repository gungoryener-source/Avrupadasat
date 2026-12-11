import Link from "next/link";
import { withAmounts } from "@/server/billing";
import { forTenant } from "@avrupadasat/db";
import { formatEur, packages } from "@avrupadasat/core/pricing";
import { fmtDate } from "@/components/AppShell";
import { ActionForm } from "@/components/panel/ActionForm";
import { Badge, Card, EmptyState, PageHeader } from "@/components/panel/ui";
import { IconCard } from "@/components/site/Icons";
import { Submit } from "@/components/Submit";
import { db } from "@/server/db";
import { INVOICE_STATUS } from "@/server/labels-ops";
import { requireClient } from "@/server/session";
import { requestCancelAction, requestPlanChangeAction } from "../portal-actions";
import { paymentProvider } from "@/server/payments";
import { cancellationEnd, NOTICE_MONTHS, REMINDER_LABEL } from "@avrupadasat/core/subscription";

export const metadata = { title: "Abonelik ve Ödemeler" };

const PLAN_DESC: Record<string, string> = {
  BASLANGIC: "Almanya'da şirket kuruluşu (tek sefer)",
  OPERASYON: "İş adresi, muhasebe koordinasyonu, stok ve sevkiyat yazılımı",
  PAZARA_GIRIS: "Depo, fulfillment, gümrük takibi, Amazon.de/eBay.de, Almanca içerik ve pazarlama",
};

export default async function SubscriptionPage() {
  const s = await requireClient("invoice.read");
  const t = forTenant(db(), s.actor.tenantId);
  const [tenant, invoices, contract] = await Promise.all([
    db().tenant.findUniqueOrThrow({
      where: { id: s.actor.tenantId },
      select: {
        packageCode: true,
        status: true,
        cancelRequestedAt: true,
        cancelEffectiveOn: true,
        billingHold: true,
        billingHoldReason: true,
      },
    }),
    t.invoice
      .findMany({
        where: { status: { not: "DRAFT" } },
        orderBy: { period: "desc" },
        take: 24,
      })
      .then((r) => r.map(withAmounts)),
    t.contract.findFirst({ orderBy: { signedAt: "desc" } }),
  ]);
  const spans = await t.subscriptionPeriod.findMany({ orderBy: { startsOn: "desc" }, take: 12 });
  const pay = paymentProvider();
  const code = tenant.packageCode as keyof typeof packages | null;
  const plan = code ? packages[code] : null;
  const monthly =
    code === "OPERASYON"
      ? packages.OPERASYON.monthly
      : code === "PAZARA_GIRIS"
        ? packages.PAZARA_GIRIS.monthly
        : 0;
  const open = invoices.filter((i) => i.status === "ISSUED" && i.kind === "INVOICE");
  const payInfo = open[0]
    ? pay.instructions({ number: open[0].number!, grossCents: open[0].grossCents })
    : null;
  const dayFmt = (d: Date) => d.toLocaleDateString("tr-TR", { timeZone: "UTC" });
  const openTotal = open.reduce((a, i) => a + i.grossCents, 0);
  const now = new Date();
  // Aylık faturalar dönem sonunda kesilir: bir sonraki fatura ayın ilk iş günlerinde
  const nextInvoice = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const canRequest = s.actor.role === "CLIENT_OWNER";
  return (
    <>
      <PageHeader
        title="Abonelik ve Ödemeler"
        desc="Paketiniz, faturalarınız ve ödeme durumunuz."
      />
      {tenant.billingHold && (
        <p className="alert-err" role="alert">
          Ödeme gecikmesi nedeniyle yeni sevkiyat bildirimi geçici olarak durduruldu
          {tenant.billingHoldReason ? ` (${tenant.billingHoldReason})` : ""}. Açık faturanız
          ödenince açılır. Depodaki siparişleriniz gönderilmeye devam eder.
        </p>
      )}
      <div className="grid grid-main">
        <div className="stack">
          <Card title="Aktif paket">
            {plan ? (
              <>
                <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
                  <b style={{ fontSize: 22, fontWeight: 600 }}>{plan.name}</b>
                  {monthly > 0 && (
                    <span className="muted">{formatEur(monthly)}/ay + kullanım, KDV hariç</span>
                  )}
                </div>
                <p className="muted" style={{ margin: "6px 0 16px" }}>
                  {PLAN_DESC[code!]}
                </p>
                <dl className="kv">
                  <dt>Sözleşme</dt>
                  <dd>
                    {contract
                      ? `${fmtDate(contract.signedAt)} tarihinde ${contract.signerName} onayladı`
                      : "—"}
                  </dd>
                  <dt>Sonraki fatura</dt>
                  <dd>
                    {monthly > 0
                      ? `${fmtDate(nextInvoice)} civarı (dönem sonu)`
                      : "Aylık ücret yok"}
                  </dd>
                  <dt>Fesih</dt>
                  <dd>{NOTICE_MONTHS} ay önceden bildirimle, ay sonunda</dd>
                </dl>
              </>
            ) : (
              <EmptyState
                icon={<IconCard size={20} />}
                title="Henüz paket yok"
                text="Teklifinizi onayladığınızda paketiniz burada görünür."
              />
            )}
          </Card>
          <Card title="Faturalar ve ödeme geçmişi" pad={false}>
            <p style={{ margin: "12px 16px 0", fontSize: 14 }}>
              <Link href="/panel/faturalar">Tüm faturalar ve OSS satış raporu (CSV) →</Link>
            </p>
            {invoices.length === 0 ? (
              <EmptyState
                title="Fatura yok"
                text="Aylık hizmet faturalarınız kesildiğinde burada listelenir."
              />
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table className="tbl tbl-stack">
                  <thead>
                    <tr>
                      <th>Fatura no</th>
                      <th>Dönem</th>
                      <th>Kesim</th>
                      <th>Vade</th>
                      <th className="num">Tutar</th>
                      <th>Ödeme</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((i) => (
                      <tr key={i.id}>
                        <td>
                          <a href={`/fatura/${i.id}`}>{i.number}</a>
                        </td>
                        <td data-l="Dönem" className="mono">
                          {i.period}
                        </td>
                        <td data-l="Kesim">{fmtDate(i.issuedAt)}</td>
                        <td data-l="Vade">{fmtDate(i.dueAt)}</td>
                        <td data-l="Tutar" className="num">
                          {formatEur(i.grossCents, { decimals: true })}
                        </td>
                        <td>
                          <Badge
                            tone={
                              i.status === "PAID"
                                ? "green"
                                : i.status === "VOID"
                                  ? "red"
                                  : i.dueAt && +i.dueAt < +now
                                    ? "red"
                                    : "amber"
                            }
                          >
                            {i.status === "PAID"
                              ? `Ödendi ${fmtDate(i.paidAt)}`
                              : i.status === "ISSUED" && i.dueAt && +i.dueAt < +now
                                ? `Vadesi geçti${i.reminderLevel ? ` · ${REMINDER_LABEL[i.reminderLevel as 1 | 2 | 3]}` : ""}`
                                : i.kind === "CREDIT_NOTE"
                                  ? "İptal faturası"
                                  : INVOICE_STATUS[i.status][0]}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
        <div className="stack">
          <Card title="Ödeme durumu">
            <dl className="kv">
              <dt>Açık fatura</dt>
              <dd>{open.length}</dd>
              <dt>Açık tutar</dt>
              <dd>{formatEur(openTotal, { decimals: true })}</dd>
              <dt>Ödeme yöntemi</dt>
              <dd>Banka havalesi</dd>
              {payInfo && (
                <>
                  <dt>Alıcı</dt>
                  <dd>{payInfo.accountHolder || "—"}</dd>
                  <dt>IBAN</dt>
                  <dd className="mono">{payInfo.iban || "—"}</dd>
                  {payInfo.bic && (
                    <>
                      <dt>BIC</dt>
                      <dd className="mono">{payInfo.bic}</dd>
                    </>
                  )}
                  <dt>Açıklama</dt>
                  <dd className="mono">{payInfo.reference}</dd>
                </>
              )}
            </dl>
            <p className="muted" style={{ fontSize: 12.5, margin: "12px 0 0" }}>
              Her fatura için açıklamaya fatura numarasını yazın. Ödemeniz bankaya ulaştığında
              muhasebe ekibimiz faturayı &quot;Ödendi&quot; olarak işaretler. Vadeden 3 gün sonra
              hatırlatma, 14 ve 28 gün sonra ihtar e-postası gönderilir.
            </p>
          </Card>
          {spans.length > 0 && (
            <Card title="Abonelik geçmişi">
              <ul className="ls">
                {spans.map((sp) => (
                  <li key={sp.id}>
                    <div className="ls-main">
                      <span>{sp.packageCode ? packages[sp.packageCode].name : "Paket yok"}</span>
                      <small>
                        {dayFmt(sp.startsOn)} –{" "}
                        {sp.endsOn ? dayFmt(new Date(+sp.endsOn - 86_400_000)) : "devam ediyor"}
                        {+sp.startsOn > +now && " (ileri tarihli)"}
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card title="Fesih">
            {tenant.cancelEffectiveOn ? (
              <p style={{ margin: 0 }}>
                Fesih onaylandı. Hizmetiniz{" "}
                <b>{dayFmt(new Date(+tenant.cancelEffectiveOn - 86_400_000))}</b> tarihine kadar
                sürer.
              </p>
            ) : tenant.cancelRequestedAt ? (
              <p style={{ margin: 0 }}>
                Fesih talebiniz {fmtDate(tenant.cancelRequestedAt)} tarihinde alındı; ekibimiz
                onaylayınca bitiş tarihi burada görünür.
              </p>
            ) : canRequest && plan ? (
              <ActionForm action={requestCancelAction}>
                <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
                  Fesih {NOTICE_MONTHS} ay önceden bildirimle, ay sonunda geçerlidir. Bugün
                  bildirirseniz hizmetiniz{" "}
                  <b>{dayFmt(new Date(+cancellationEnd(now) - 86_400_000))}</b> tarihine kadar
                  sürer.
                </p>
                <div className="field">
                  <label htmlFor="cancel-reason">Neden (isteğe bağlı)</label>
                  <textarea id="cancel-reason" name="reason" rows={2} maxLength={500} />
                </div>
                <label className="chk">
                  <input type="checkbox" name="confirm" /> Aboneliğimi feshetmek istiyorum
                </label>
                <div>
                  <Submit className="btn btn-o btn-sm">Fesih talebi gönder</Submit>
                </div>
              </ActionForm>
            ) : (
              <p className="muted" style={{ margin: 0 }}>
                Fesih talebini firma sahibi gönderebilir.
              </p>
            )}
          </Card>
          <Card title="Paket değiştir">
            {canRequest ? (
              <ActionForm action={requestPlanChangeAction}>
                <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
                  Talebiniz ekibimize iletilir. Onaylanınca yükseltme hemen, düşürme ay başında
                  yürürlüğe girer; aylık ücret o ayın faturasında gün bazlı hesaplanır.
                </p>
                <div className="field">
                  <label htmlFor="plan">İstenen paket</label>
                  <select
                    id="plan"
                    name="plan"
                    defaultValue={code === "PAZARA_GIRIS" ? "OPERASYON" : "PAZARA_GIRIS"}
                  >
                    {(Object.keys(packages) as (keyof typeof packages)[]).map((k) => (
                      <option key={k} value={k} disabled={k === code}>
                        {packages[k].name}
                        {k === code ? " (mevcut)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="note">Not (isteğe bağlı)</label>
                  <textarea id="note" name="note" rows={3} />
                </div>
                <div>
                  <Submit>Talep gönder</Submit>
                </div>
              </ActionForm>
            ) : (
              <p className="muted" style={{ margin: 0 }}>
                Paket değişikliğini firma yöneticisi talep edebilir.
              </p>
            )}
            <p style={{ margin: "12px 0 0", fontSize: 13 }}>
              <Link href="/fiyatlar">Paketleri karşılaştır</Link>
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
