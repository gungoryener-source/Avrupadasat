import Link from "next/link";
import { withAmounts } from "@/server/billing";
import { can, isExternal } from "@avrupadasat/core/roles";
import { tenantScope } from "@/server/admin-data";
import { formatEur, packages } from "@avrupadasat/core/pricing";
import type { Prisma } from "@avrupadasat/db";
import { fmtDate } from "@/components/AppShell";
import { PackageForm } from "@/components/panel/PackageForm";
import {
  Badge,
  Card,
  EmptyState,
  PageHeader,
  Pager,
  Stat,
  Toolbar,
  pageNum,
  sp,
} from "@/components/panel/ui";
import { IconCard } from "@/components/site/Icons";
import { db } from "@/server/db";
import { PACKAGE_LABEL, TENANT_STATUS } from "@/server/labels";
import { requireStaff } from "@/server/session";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { confirmCancellation, setBillingHold, withdrawCancellation } from "@/server/subscriptions";
import { cancellationEnd, daysOverdue, REMINDER_LABEL } from "@avrupadasat/core/subscription";
import { Submit } from "@/components/Submit";

export const metadata = { title: "Abonelikler" };

async function cancelDecisionAction(fd: FormData) {
  "use server";
  const s = await requireStaff("subscription.manage");
  const tenantId = String(fd.get("tenantId") ?? "");
  const r =
    fd.get("op") === "confirm"
      ? await confirmCancellation(s.actor, tenantId)
      : await withdrawCancellation(s.actor, tenantId);
  revalidatePath("/admin/abonelikler");
  if (!r.ok) redirect(`/admin/abonelikler?hata=${encodeURIComponent(r.error)}`);
}

async function holdAction(fd: FormData) {
  "use server";
  const s = await requireStaff("invoice.write");
  const r = await setBillingHold(
    s.actor,
    String(fd.get("tenantId") ?? ""),
    fd.get("op") === "on",
    String(fd.get("reason") ?? ""),
  );
  revalidatePath("/admin/abonelikler");
  if (!r.ok) redirect(`/admin/abonelikler?hata=${encodeURIComponent(r.error)}`);
}

export default async function Subscriptions({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const s = await requireStaff("invoice.read");
  const q = sp(await searchParams);
  const manage = can(s.actor.role, "subscription.manage");
  const finance = can(s.actor.role, "invoice.write");
  const now = new Date();
  const [cancels, overdue] = await Promise.all([
    db().tenant.findMany({
      where: {
        cancelRequestedAt: { not: null },
        ...(isExternal(s.actor.role) ? { id: { in: [...(s.actor.partnerTenantIds ?? [])] } } : {}),
      },
      select: { id: true, name: true, cancelRequestedAt: true, cancelEffectiveOn: true },
      orderBy: { cancelRequestedAt: "asc" },
    }),
    db()
      .invoice.findMany({
        where: { kind: "INVOICE", status: "ISSUED", dueAt: { lt: now }, ...tenantScope(s.actor) },
        include: {
          tenant: { select: { id: true, name: true, billingHold: true, billingHoldReason: true } },
        },
        orderBy: { dueAt: "asc" },
        take: 100,
      })
      .then((r) => r.map(withAmounts)),
  ]);
  const dayFmt = (d: Date) => d.toLocaleDateString("tr-TR", { timeZone: "UTC" });
  const page = pageNum(q.sayfa);
  const size = 25;
  const where: Prisma.TenantWhereInput = {
    vendorId: null,
    systemRole: null,
    ...(q.paket === "yok"
      ? { packageCode: null }
      : q.paket && q.paket in PACKAGE_LABEL
        ? { packageCode: q.paket as keyof typeof PACKAGE_LABEL }
        : {}),
    ...(q.q ? { name: { contains: q.q, mode: "insensitive" } } : {}),
  };
  const [tenants, total, counts, requests] = await Promise.all([
    db().tenant.findMany({
      where,
      orderBy: { name: "asc" },
      take: size,
      skip: (page - 1) * size,
      include: {
        contracts: { orderBy: { signedAt: "desc" }, take: 1 },
        invoices: { orderBy: { period: "desc" }, take: 1 },
      },
    }),
    db().tenant.count({ where }),
    db().tenant.groupBy({
      by: ["packageCode"],
      _count: true,
      where: { status: { not: "CLOSED" } },
    }),
    db().ticket.findMany({
      where: {
        category: "FATURA",
        subject: { startsWith: "Paket değişikliği" },
        status: { in: ["OPEN", "WAITING_TEAM", "WAITING_CUSTOMER"] },
      },
      include: { tenant: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
      take: 20,
    }),
  ]);
  const count = (k: string | null) => counts.find((c) => c.packageCode === k)?._count ?? 0;
  return (
    <>
      <PageHeader
        title="Abonelikler"
        desc="Paket kayıtları. Bu ekranda ödeme alınmaz; ücretler aylık faturaya yansır (banka havalesi)."
      />
      <div className="stats" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))" }}>
        {(Object.keys(packages) as (keyof typeof packages)[]).map((k) => (
          <Stat key={k} label={packages[k].name} value={count(k)} hint="açık firma" />
        ))}
        <Stat label="Paket yok" value={count(null)} hint="açık firma" />
      </div>
      {q.hata && (
        <p className="alert-err" role="alert">
          {String(q.hata).slice(0, 200)}
        </p>
      )}
      {cancels.length > 0 && (
        <Card title={`Fesih talepleri (${cancels.length})`}>
          <ul className="ls">
            {cancels.map((c) => {
              const end = c.cancelEffectiveOn ?? cancellationEnd(c.cancelRequestedAt!);
              return (
                <li key={c.id}>
                  <div className="ls-main">
                    <Link href={`/admin/musteriler/${c.id}?sekme=fatura`}>{c.name}</Link>
                    <small>
                      Talep {fmtDate(c.cancelRequestedAt)} · son gün{" "}
                      {dayFmt(new Date(+end - 86_400_000))}
                      {c.cancelEffectiveOn ? " (onaylandı)" : " (onay bekliyor)"}
                    </small>
                  </div>
                  {manage && (
                    <form action={cancelDecisionAction} className="row-actions">
                      <input type="hidden" name="tenantId" value={c.id} />
                      {!c.cancelEffectiveOn && (
                        <button className="btn btn-sm" name="op" value="confirm">
                          Feshi onayla
                        </button>
                      )}
                      <button className="btn btn-o btn-sm" name="op" value="withdraw">
                        Geri al
                      </button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {overdue.length > 0 && (
        <Card title={`Vadesi geçen faturalar (${overdue.length})`}>
          <div className="tw" style={{ border: 0 }}>
            <table className="tbl tbl-stack">
              <thead>
                <tr>
                  <th>Firma</th>
                  <th>Fatura</th>
                  <th className="num">Tutar</th>
                  <th>Gecikme</th>
                  <th>Gönderilen</th>
                  <th>Sevkiyat bekletme</th>
                </tr>
              </thead>
              <tbody>
                {overdue.map((i) => (
                  <tr key={i.id}>
                    <td>{i.tenant.name}</td>
                    <td data-l="Fatura" className="mono">
                      <a href={`/fatura/${i.id}`} target="_blank" rel="noopener">
                        {i.number}
                      </a>
                    </td>
                    <td data-l="Tutar" className="num">
                      {formatEur(i.grossCents, { decimals: true })}
                    </td>
                    <td data-l="Gecikme">{daysOverdue(i.dueAt, now)} gün</td>
                    <td data-l="Gönderilen">
                      {i.reminderLevel ? (
                        <Badge tone={i.reminderLevel >= 3 ? "red" : "amber"}>
                          {REMINDER_LABEL[i.reminderLevel as 1 | 2 | 3]}
                        </Badge>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td data-l="Bekletme">
                      {i.tenant.billingHold ? (
                        <>
                          <Badge tone="red">Açık</Badge>{" "}
                          {finance && (
                            <form action={holdAction} style={{ display: "inline" }}>
                              <input type="hidden" name="tenantId" value={i.tenant.id} />
                              <input type="hidden" name="op" value="off" />
                              <Submit className="btn btn-o btn-sm" pendingText="…">
                                Kaldır
                              </Submit>
                            </form>
                          )}
                        </>
                      ) : finance ? (
                        <form action={holdAction} className="row-actions">
                          <input type="hidden" name="tenantId" value={i.tenant.id} />
                          <input type="hidden" name="op" value="on" />
                          <input
                            name="reason"
                            required
                            minLength={5}
                            maxLength={300}
                            placeholder="Neden"
                            aria-label={`${i.tenant.name} bekletme nedeni`}
                            defaultValue={`${i.number} ödenmedi`}
                          />
                          <Submit className="btn btn-o btn-sm" pendingText="…">
                            Yeni sevkiyatı beklet
                          </Submit>
                        </form>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>
            Hatırlatmalar otomatik gider (vade +3, +14, +28 gün). Bekletme yalnız yeni sevkiyat
            bildirimini durdurur; depodaki siparişler gönderilmeye devam eder.
          </p>
        </Card>
      )}
      {requests.length > 0 && (
        <Card title={`Bekleyen paket değişikliği talepleri (${requests.length})`}>
          <ul className="ls">
            {requests.map((r) => (
              <li key={r.id}>
                <div className="ls-main">
                  <Link href={`/admin/destek/${r.id}`}>
                    #{r.number} {r.subject}
                  </Link>
                  <small>
                    {r.tenant.name} · {fmtDate(r.createdAt, true)}
                  </small>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div style={{ height: 16 }} />
      <Toolbar
        q={q.q}
        placeholder="Firma adı"
        filters={[
          {
            name: "paket",
            label: "Paket",
            value: q.paket,
            options: [
              ...Object.entries(PACKAGE_LABEL).map(([value, label]) => ({ value, label })),
              { value: "yok", label: "Paket yok" },
            ],
          },
        ]}
      />
      {total === 0 ? (
        <Card>
          <EmptyState
            icon={<IconCard size={20} />}
            title="Firma yok"
            text="Filtreleri değiştirin."
          />
        </Card>
      ) : (
        <div className="tw">
          <table className="tbl tbl-stack">
            <thead>
              <tr>
                <th>Firma</th>
                <th>Durum</th>
                <th>Paket</th>
                <th>Sözleşme</th>
                <th>Son fatura</th>
                {manage && <th>Paket değiştir</th>}
              </tr>
            </thead>
            <tbody>
              {tenants.map((t) => {
                const inv = t.invoices[0];
                const c = t.contracts[0];
                return (
                  <tr key={t.id}>
                    <td>
                      <Link href={`/admin/musteriler/${t.id}?sekme=fatura`}>{t.name}</Link>
                    </td>
                    <td data-l="Durum">{TENANT_STATUS[t.status]}</td>
                    <td data-l="Paket">
                      {t.packageCode ? (
                        PACKAGE_LABEL[t.packageCode]
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td data-l="Sözleşme">
                      {c ? (
                        `${fmtDate(c.signedAt)} · ${c.signerName}`
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td data-l="Son fatura">
                      {inv ? (
                        <>
                          {inv.period} ·{" "}
                          {formatEur(withAmounts(inv).grossCents, { decimals: true })}{" "}
                          <Badge
                            tone={
                              inv.status === "PAID"
                                ? "green"
                                : inv.status === "ISSUED"
                                  ? "amber"
                                  : "neutral"
                            }
                          >
                            {inv.status === "PAID"
                              ? "Ödendi"
                              : inv.status === "ISSUED"
                                ? "Ödeme bekliyor"
                                : inv.status === "VOID"
                                  ? "İptal"
                                  : "Taslak"}
                          </Badge>
                        </>
                      ) : (
                        <span className="muted">Henüz yok</span>
                      )}
                    </td>
                    {manage && (
                      <td data-l="Paket değiştir">
                        <PackageForm tenantId={t.id} current={t.packageCode} />
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} pageSize={size} total={total} params={{ q: q.q, paket: q.paket }} />
    </>
  );
}
