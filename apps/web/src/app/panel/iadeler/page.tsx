import Link from "next/link";
import { forTenant, type Prisma } from "@avrupadasat/db";
import { fmtDate } from "@/components/AppShell";
import {
  Badge,
  EmptyState,
  PageHeader,
  Pager,
  Tabs,
  Toolbar,
  pageNum,
  sp,
} from "@/components/panel/ui";
import { IconReturn } from "@/components/site/Icons";
import { db } from "@/server/db";
import { RETURN_CONDITION } from "@/server/labels-ops";
import { requireClient } from "@/server/session";
import { returnReport } from "@/server/returns";
import { downloadable } from "@/server/files";
import { Card } from "@/components/panel/ui";
import { siteUrl } from "@avrupadasat/core/site-url";
import {
  RETURN_REASON_TR,
  RETURN_REASONS,
  RETURN_WINDOW_DAYS,
  type ReturnReasonCode,
} from "@avrupadasat/core/returns";

export const metadata = { title: "İadeler" };

export default async function ReturnsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const s = await requireClient("order.read");
  const q = sp(await searchParams);
  const page = pageNum(q.sayfa);
  const size = 25;
  const where: Prisma.ReturnItemWhereInput = {
    ...(q.durum === "bekliyor"
      ? { condition: null }
      : q.durum && q.durum in RETURN_CONDITION
        ? { condition: q.durum as keyof typeof RETURN_CONDITION }
        : {}),
    ...(q.q
      ? {
          OR: [
            { sku: { contains: q.q, mode: "insensitive" } },
            { reason: { contains: q.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const t = forTenant(db(), s.actor.tenantId);
  const [items, total, sellable, damaged] = await Promise.all([
    t.returnItem.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: size,
      skip: (page - 1) * size,
      include: { order: { select: { externalId: true, channel: true } } },
    }),
    t.returnItem.count({ where }),
    t.returnItem.aggregate({ where: { condition: "SELLABLE" }, _sum: { quantity: true } }),
    t.returnItem.aggregate({ where: { condition: "DAMAGED" }, _sum: { quantity: true } }),
  ]);
  const [report, expected] = await Promise.all([
    returnReport(s.actor.tenantId, 90),
    t.returnRequest.findMany({
      where: { receivedAt: null },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        order: { select: { externalId: true } },
        items: { select: { sku: true, quantity: true, reasonCode: true } },
        photos: { select: { id: true, scanStatus: true } },
      },
    }),
  ]);
  const reasonText = (r: { reasonCode: ReturnReasonCode | null; reason: string | null }) =>
    [r.reasonCode ? RETURN_REASON_TR[r.reasonCode] : null, r.reason].filter(Boolean).join(" · ") ||
    "—";
  const topReasons = RETURN_REASONS.map((k) => [k, report.totals[k] ?? 0] as const)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  return (
    <>
      <PageHeader
        title="İadeler"
        desc="İadeler Almanya'daki depoda kontrol edilir; satılabilir olanlar stoğa döner."
      />
      <Tabs
        active="returns"
        items={[
          { key: "orders", label: "Siparişler", href: "/panel/siparisler" },
          { key: "returns", label: "İadeler", href: "/panel/iadeler" },
          { key: "messages", label: "Alıcı mesajları", href: "/panel/mesajlar" },
        ]}
      />
      <div className="stats" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))" }}>
        <div className="st">
          <div className="st-l">Kayıtlı iade</div>
          <div className="st-v">{total}</div>
        </div>
        <div className="st">
          <div className="st-l">Stoğa dönen adet</div>
          <div className="st-v">{sellable._sum.quantity ?? 0}</div>
        </div>
        <div className="st">
          <div className="st-l">Hasarlı adet</div>
          <div className="st-v">{damaged._sum.quantity ?? 0}</div>
        </div>
      </div>
      <div className="grid grid-2" style={{ margin: "16px 0", alignItems: "start" }}>
        <Card title="Son 90 gün: ürün başına iade oranı">
          {report.rows.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              Bu dönemde gönderim veya iade yok.
            </p>
          ) : (
            <>
              <p style={{ marginTop: 0 }}>
                Toplam: <b>{report.returned}</b> iade / <b>{report.shipped}</b> gönderilen
                {report.rate != null && (
                  <>
                    {" "}
                    · <b>%{report.rate.toLocaleString("tr-TR")}</b>
                  </>
                )}
              </p>
              <table className="tbl tbl-stack">
                <thead>
                  <tr>
                    <th>Ürün</th>
                    <th className="num">Gönderilen</th>
                    <th className="num">İade</th>
                    <th className="num">Oran</th>
                    <th>Başlıca neden</th>
                  </tr>
                </thead>
                <tbody>
                  {report.rows.slice(0, 15).map((r) => {
                    const top = Object.entries(r.reasons).sort((a, b) => b[1] - a[1])[0];
                    return (
                      <tr key={r.sku}>
                        <td>
                          <span className="mono">{r.sku}</span>
                          <div className="muted" style={{ fontSize: 12 }}>
                            {r.name}
                          </div>
                        </td>
                        <td data-l="Gönderilen" className="num">
                          {r.shipped}
                        </td>
                        <td data-l="İade" className="num">
                          {r.returned}
                        </td>
                        <td data-l="Oran" className="num">
                          {r.rate == null ? (
                            "—"
                          ) : (
                            <span
                              className={r.rate >= 10 ? "tag red" : r.rate >= 5 ? "tag warn" : ""}
                            >
                              %{r.rate.toLocaleString("tr-TR")}
                            </span>
                          )}
                        </td>
                        <td data-l="Başlıca neden" style={{ fontSize: 13 }}>
                          {top
                            ? `${RETURN_REASON_TR[top[0] as ReturnReasonCode]} (${top[1]})`
                            : "—"}
                          {r.sellerFault > 0 && (
                            <div className="muted" style={{ fontSize: 12 }}>
                              Ürün/gönderim kaynaklı: {r.sellerFault}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
        </Card>
        <Card title="İade nedenleri (90 gün)">
          {topReasons.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              Nedeni bildirilen iade yok.
            </p>
          ) : (
            <ul className="ls">
              {topReasons.map(([k, n]) => (
                <li key={k}>
                  <div className="ls-main">
                    <span>{RETURN_REASON_TR[k]}</span>
                  </div>
                  <b>{n}</b>
                </li>
              ))}
            </ul>
          )}
          <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>
            Alıcılarınız iadeyi Almanca sayfadan bildirir:{" "}
            <span className="mono">{siteUrl().replace(/^https?:\/\//, "")}/retoure</span>. Sipariş
            no ve posta koduyla doğrulanır; süre kargodan itibaren {RETURN_WINDOW_DAYS} gün. Bu
            bağlantıyı mağazanızdaki iade bilgisine ekleyin.
          </p>
        </Card>
      </div>
      {expected.length > 0 && (
        <Card title={`Yolda olan iadeler (${expected.length})`}>
          <ul className="ls">
            {expected.map((e) => (
              <li key={e.id}>
                <div className="ls-main">
                  <span>
                    <b className="mono">{e.rmaCode}</b> · sipariş {e.order.externalId}
                  </span>
                  <small>
                    {e.items
                      .map(
                        (i) =>
                          `${i.quantity}× ${i.sku} (${reasonText({ reasonCode: i.reasonCode, reason: null })})`,
                      )
                      .join(", ")}{" "}
                    · {fmtDate(e.createdAt, true)}
                  </small>
                </div>
                <span>
                  {e.photos
                    .filter((p) => downloadable(p.scanStatus))
                    .map((p, n) => (
                      <a
                        key={p.id}
                        href={`/panel/iadeler/foto/${p.id}`}
                        target="_blank"
                        rel="noopener"
                        style={{ marginLeft: 6 }}
                      >
                        Foto {n + 1}
                      </a>
                    ))}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Toolbar
        q={q.q}
        placeholder="SKU veya neden"
        filters={[
          {
            name: "durum",
            label: "Durum",
            value: q.durum,
            options: [
              { value: "bekliyor", label: "Kontrol bekliyor" },
              ...Object.entries(RETURN_CONDITION).map(([value, label]) => ({ value, label })),
            ],
          },
        ]}
      />
      {items.length === 0 ? (
        <div className="pc">
          <EmptyState
            icon={<IconReturn size={20} />}
            title={q.q || q.durum ? "Sonuç yok" : "Henüz iade yok"}
            text="Pazaryerinden gelen iadeler depoya ulaştığında burada listelenir."
          />
        </div>
      ) : (
        <div className="tw">
          <table className="tbl tbl-stack">
            <thead>
              <tr>
                <th>Tarih</th>
                <th>Sipariş</th>
                <th>SKU</th>
                <th className="num">Adet</th>
                <th>Neden</th>
                <th>Durum</th>
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id}>
                  <td data-l="Tarih">{fmtDate(r.createdAt)}</td>
                  <td data-l="Sipariş" className="mono">
                    {r.order?.externalId ?? "—"}
                  </td>
                  <td data-l="SKU" className="mono">
                    {r.sku}
                  </td>
                  <td data-l="Adet" className="num">
                    {r.quantity}
                  </td>
                  <td data-l="Neden">
                    {reasonText(r)}
                    {r.status === "REQUESTED" && (
                      <>
                        {" "}
                        <Badge tone="blue">Yolda</Badge>
                      </>
                    )}
                  </td>
                  <td>
                    {r.condition ? (
                      <Badge
                        tone={
                          r.condition === "DAMAGED"
                            ? "red"
                            : r.condition === "REPACK"
                              ? "amber"
                              : "green"
                        }
                      >
                        {RETURN_CONDITION[r.condition]}
                      </Badge>
                    ) : (
                      <Badge tone="amber">Kontrol bekliyor</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} pageSize={size} total={total} params={{ q: q.q, durum: q.durum }} />
      <p className="muted" style={{ fontSize: 13 }}>
        Bir iadeyle ilgili sorunuz mu var?{" "}
        <Link href="/panel/destek/yeni?kategori=SIPARIS">Destek talebi açın</Link>.
      </p>
    </>
  );
}
