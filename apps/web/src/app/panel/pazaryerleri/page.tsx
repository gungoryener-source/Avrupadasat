import Link from "next/link";
import { listingProblems } from "@avrupadasat/core/channel-sync";
import { forTenant } from "@avrupadasat/db";
import { Submit } from "@/components/Submit";
import { fmtDate } from "@/components/AppShell";
import { Badge, Card, PageHeader } from "@/components/panel/ui";
import { IconPlug } from "@/components/site/Icons";
import { db } from "@/server/db";
import { CHANNEL_LABEL } from "@/server/labels-ops";
import { registrationState } from "@/server/panel";
import { requireClient } from "@/server/session";
import { channelSettingsAction } from "./actions";

export const metadata = { title: "Pazaryerleri" };

const CHANNELS = [
  { ch: "AMAZON", name: "Amazon Almanya", api: "Selling Partner API (SP-API)" },
  { ch: "EBAY", name: "eBay Almanya", api: "eBay Sell API" },
  { ch: "WEBSHOP", name: "Shopify", api: "Shopify Admin API + webhook" },
] as const;

export default async function MarketplacesPage() {
  const s = await requireClient("order.read");
  const t = forTenant(db(), s.actor.tenantId);
  const [conns, reg, counts, trackingIssues, items, contents] = await Promise.all([
    t.marketplaceConnection.findMany(),
    registrationState(s.actor.tenantId),
    t.order.groupBy({ by: ["channel"], _count: true }),
    t.order.findMany({
      where: { trackingPushError: { not: null }, trackingPushedAt: null },
      select: {
        id: true,
        externalId: true,
        channel: true,
        trackingPushError: true,
        trackingPushAttempts: true,
      },
      take: 20,
    }),
    t.stockItem.findMany({
      select: {
        id: true,
        sku: true,
        ean: true,
        priceCents: true,
        gpsrManufacturer: true,
        gpsrResponsible: true,
        contentApprovedAt: true,
      },
      orderBy: { sku: "asc" },
    }),
    t.productContent.findMany({ where: { status: "APPROVED" }, select: { sku: true } }),
  ]);
  const approved = new Set(contents.map((c) => c.sku));
  const notReady = items
    .map((i) => ({
      id: i.id,
      sku: i.sku,
      problems: listingProblems({
        ...i,
        contentApproved: Boolean(i.contentApprovedAt) || approved.has(i.sku),
      }),
    }))
    .filter((x) => x.problems.length);
  const liveEnabled = (process.env.INTEGRATIONS_MODE ?? "mock") === "live";
  return (
    <>
      <PageHeader
        title="Pazaryerleri"
        desc="Satış kanallarınızın bağlantı ve senkronizasyon durumu. Bağlantı ayarları Siparişler sayfasındadır."
        actions={
          <Link href="/panel/siparisler#kanal-AMAZON" className="btn">
            Bağlantıları yönet
          </Link>
        }
      />
      {!liveEnabled && (
        <div className="note" style={{ padding: "12px 16px", marginBottom: 16 }}>
          <b>Demo modu.</b> Bu ortamda pazaryeri bağlantıları gerçek API&apos;ye bağlanmaz;
          siparişler örnek veriyle üretilir. Gerçek bağlantı, API anahtarları tanımlanıp canlı moda
          geçildiğinde açılır.
        </div>
      )}
      {reg.salesLocked && (
        <div className="alert-warn" style={{ padding: "12px 16px", marginBottom: 16 }}>
          Satış kanalları vergi numaraları tamamlanınca bağlanabilir.
        </div>
      )}
      <div className="grid grid-3">
        {CHANNELS.map(({ ch, name, api }) => {
          const c = conns.find((x) => x.channel === ch);
          const orders = counts.find((x) => x.channel === ch)?._count ?? 0;
          const state = !c
            ? "none"
            : c.status !== "ACTIVE"
              ? "off"
              : c.mode === "live"
                ? "live"
                : "demo";
          return (
            <Card
              key={ch}
              title={
                <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                  <IconPlug size={18} /> {name}
                </span>
              }
              action={
                state === "live" ? (
                  <Badge tone="green">Bağlı (canlı)</Badge>
                ) : state === "demo" ? (
                  <Badge tone="blue">Bağlı (demo)</Badge>
                ) : state === "off" ? (
                  <Badge tone="amber">Durduruldu</Badge>
                ) : (
                  <Badge>Bağlı değil</Badge>
                )
              }
            >
              <dl className="kv">
                <dt>Kanal</dt>
                <dd>{CHANNEL_LABEL[ch]}</dd>
                <dt>Entegrasyon</dt>
                <dd>{api}</dd>
                <dt>Mağaza</dt>
                <dd>{c?.externalAccount ?? "—"}</dd>
                <dt>Son senkronizasyon</dt>
                <dd>{c?.lastSyncAt ? fmtDate(c.lastSyncAt, true) : "—"}</dd>
                <dt>Sipariş</dt>
                <dd>{orders}</dd>
                <dt>Son hata</dt>
                <dd>
                  {c?.lastError ? (
                    <span style={{ color: "var(--err)" }}>{c.lastError}</span>
                  ) : (
                    "Yok"
                  )}
                </dd>
                {c?.nextAttemptAt && c.nextAttemptAt > new Date(0) && c.failCount > 0 && (
                  <>
                    <dt>Sonraki deneme</dt>
                    <dd>{fmtDate(c.nextAttemptAt, true)}</dd>
                  </>
                )}
                <dt>Stok güncellemesi</dt>
                <dd>
                  {!c ? (
                    "—"
                  ) : !c.stockSyncEnabled ? (
                    "Kapalı"
                  ) : c.stockPushError ? (
                    <span style={{ color: "var(--err)" }}>{c.stockPushError}</span>
                  ) : c.lastStockPushAt ? (
                    fmtDate(c.lastStockPushAt, true)
                  ) : (
                    "Henüz gönderilmedi"
                  )}
                </dd>
              </dl>
              {c && (
                <form action={channelSettingsAction} className="form" style={{ marginTop: 12 }}>
                  <input type="hidden" name="channel" value={ch} />
                  <label className="check">
                    <input
                      type="checkbox"
                      name="stockSyncEnabled"
                      defaultChecked={c.stockSyncEnabled}
                    />
                    <span>Stok miktarını kanala otomatik gönder</span>
                  </label>
                  <div className="field">
                    <label htmlFor={`buf-${ch}`}>
                      Güvenlik tamponu (adet, her üründen düşülür)
                    </label>
                    <input
                      id={`buf-${ch}`}
                      name="stockBufferUnits"
                      type="number"
                      min={0}
                      max={1000}
                      defaultValue={c.stockBufferUnits}
                      style={{ width: 120 }}
                    />
                  </div>
                  <Submit>Kaydet</Submit>
                </form>
              )}
              <div style={{ marginTop: 16 }}>
                <Link className="btn btn-o btn-sm" href={`/panel/siparisler#kanal-${ch}`}>
                  {c ? "Yönet" : "Bağla"}
                </Link>
              </div>
            </Card>
          );
        })}
      </div>
      <p className="muted" style={{ fontSize: 13, marginTop: 12 }}>
        Kanala bildirilen miktar: depodaki adet − siparişlere ayrılan − son kullanma tarihi geçmiş
        partiler − güvenlik tamponu. Değişen ürünler düzenli aralıklarla, tamamı günde bir kez
        gönderilir.
      </p>
      {trackingIssues.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <Card title="Kanala bildirilemeyen takip numaraları">
            <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
              Otomatik yeniden deneniyor. 8 denemede de başarısız olursa pazaryeri panelinden elle
              girin.
            </p>
            <table className="tbl">
              <tbody>
                {trackingIssues.map((o) => (
                  <tr key={o.id}>
                    <td className="mono">{o.externalId}</td>
                    <td>{CHANNEL_LABEL[o.channel]}</td>
                    <td>{o.trackingPushAttempts}/8</td>
                    <td style={{ color: "var(--err)" }}>{o.trackingPushError}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}
      <div style={{ marginTop: 16 }}>
        <Card title={`Listelemeye hazır olmayan ürünler: ${notReady.length} / ${items.length}`}>
          {notReady.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              Tüm ürünlerde Almanca içerik, EAN, fiyat ve GPSR bilgileri tamam.
            </p>
          ) : (
            <table className="tbl">
              <tbody>
                {notReady.slice(0, 50).map((x) => (
                  <tr key={x.sku}>
                    <td className="mono">
                      <Link href={`/panel/stok/urun/${x.id}`}>{x.sku}</Link>
                    </td>
                    <td>Eksik: {x.problems.join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </>
  );
}
