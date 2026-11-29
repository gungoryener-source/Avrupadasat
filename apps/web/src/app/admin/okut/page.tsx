import Link from "next/link";
import { can, isExternal, STAFF_ROLES } from "@avrupadasat/core/roles";
import { PickConsole } from "@/components/panel/PickConsole";
import { PutawayConsole } from "@/components/panel/PutawayConsole";
import { Scanner } from "@/components/panel/Scanner";
import { Card, PageHeader, Tabs } from "@/components/panel/ui";
import { tenantScope } from "@/server/admin-data";
import { db } from "@/server/db";
import { pickState } from "@/server/fulfillment";
import { requireStaff } from "@/server/session";
import { listStocktakes } from "@/server/stocktake";

export const metadata = { title: "Barkod okut" };

/** Okutunca yapılacak işlem: bilgi, mal kabul, raf değişikliği, sayım, toplama */
const MODES = [
  { key: "bilgi", label: "Ürün bilgisi" },
  { key: "kabul", label: "Mal kabul" },
  { key: "raf", label: "Raf değişikliği" },
  { key: "sayim", label: "Sayım" },
  { key: "toplama", label: "Toplama" },
] as const;

export default async function AdminScan({
  searchParams,
}: {
  searchParams: Promise<{ islem?: string; siparis?: string; sonuc?: string; hata?: string }>;
}) {
  const s = await requireStaff("stock.read");
  const write = can(s.actor.role, "stock.write");
  const { islem, siparis, sonuc, hata } = await searchParams;
  const mode = MODES.find((m) => m.key === islem)?.key ?? "bilgi";
  const open =
    mode === "kabul"
      ? await db().shipment.findMany({
          where: { ...tenantScope(s.actor), receivedAt: null },
          orderBy: [{ expectedAt: { sort: "asc", nulls: "last" } }],
          take: 50,
          select: {
            id: true,
            reference: true,
            stage: true,
            expectedAt: true,
            tenant: { select: { name: true } },
          },
        })
      : [];
  const pick = mode === "toplama" && siparis ? await pickState(s.actor, siparis) : null;
  const pickQueue =
    mode === "toplama" && !pick && can(s.actor.role, "order.write")
      ? await db().order.findMany({
          where: { ...tenantScope(s.actor), status: "ALLOCATED" },
          orderBy: { orderedAt: "asc" },
          take: 50,
          select: {
            id: true,
            externalId: true,
            orderedAt: true,
            tenant: { select: { name: true } },
            lines: { select: { quantity: true } },
          },
        })
      : [];
  const openTakes =
    mode === "sayim" ? (await listStocktakes(s.actor)).filter((t) => t.status === "OPEN") : [];
  return (
    <>
      <PageHeader
        title="Barkod okut"
        crumbs={[{ href: "/admin/stok", label: "Depo ve stok" }]}
        desc={
          isExternal(s.actor.role)
            ? "Yalnız atandığınız firmaların ürünleri bulunur."
            : "Okutmadan önce yapılacak işlemi seçin."
        }
      />
      <Tabs
        active={mode}
        items={MODES.map((m) => ({
          key: m.key,
          label: m.label,
          href: `/admin/okut?islem=${m.key}`,
        }))}
      />
      {mode === "bilgi" && (
        <Scanner showTenant={STAFF_ROLES.includes(s.actor.role) || isExternal(s.actor.role)} />
      )}
      {mode === "kabul" && (
        <Card title="Mal kabul edilecek sevkiyatı seçin">
          {open.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              Kabul bekleyen sevkiyat yok.
            </p>
          ) : (
            <ul className="ls">
              {open.map((x) => (
                <li key={x.id}>
                  <div className="ls-main">
                    <b className="mono">{x.reference}</b>
                    <small>{x.tenant.name}</small>
                  </div>
                  <Link className="btn btn-sm" href={`/admin/sevkiyatlar/${x.id}/kabul`}>
                    Okutmaya başla
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      {mode === "raf" &&
        (write ? (
          <PutawayConsole />
        ) : (
          <p className="alert-warn">Raf değişikliği için stok yazma yetkisi gerekir.</p>
        ))}
      {mode === "sayim" && (
        <Card title="Açık sayımlar">
          {openTakes.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              Açık sayım yok. <Link href="/admin/stok/sayim">Yeni sayım başlatın</Link>.
            </p>
          ) : (
            <ul className="ls">
              {openTakes.map((t) => (
                <li key={t.id}>
                  <div className="ls-main">
                    <Link href={`/admin/stok/sayim/${t.id}`}>{t.tenantName}</Link>
                    <small>
                      {t.scope ? `Raf ${t.scope}…` : "Tüm stok"} · {t.counted}/{t.lines} satır
                    </small>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      {mode === "toplama" && (
        <>
          {sonuc === "paket" && (
            <p className="alert-ok" role="status">
              Sipariş paketlendi. Sıradakini seçin.
            </p>
          )}
          {hata && (
            <p className="alert-err" role="alert">
              {hata.slice(0, 200)}
            </p>
          )}
          {pick ? (
            <>
              <p style={{ margin: "0 0 10px" }}>
                <b className="mono">{pick.orderNo}</b> · {pick.tenantName} ·{" "}
                <Link href="/admin/okut?islem=toplama">Başka sipariş</Link>
              </p>
              <PickConsole key={pick.id} state={pick} />
            </>
          ) : (
            <Card title="Toplanacak siparişler (eskiden yeniye)">
              {pickQueue.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>
                  Hazırlanacak sipariş yok.
                </p>
              ) : (
                <ul className="ls">
                  {pickQueue.map((o) => (
                    <li key={o.id}>
                      <div className="ls-main">
                        <Link href={`/admin/okut?islem=toplama&siparis=${o.id}`}>
                          {o.externalId}
                        </Link>
                        <small>
                          {o.tenant.name} · {o.lines.reduce((n, l) => n + l.quantity, 0)} adet
                        </small>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </>
      )}
    </>
  );
}
