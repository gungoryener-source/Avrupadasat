import { isDemo } from "@avrupadasat/core/demo";
import Link from "next/link";
import { brand } from "@avrupadasat/core/brand.config";
import { PRICE_LIST_VERSION } from "@avrupadasat/core/pricing";
import { mailProvider } from "@avrupadasat/outbox";
import { Badge, Card, PageHeader } from "@/components/panel/ui";
import { Submit } from "@/components/Submit";
import { db } from "@/server/db";
import { env, SESSION_DAYS, SESSION_IDLE_MINUTES } from "@/server/env";
import { outboxRunner } from "@/server/health";
import { requireStaff } from "@/server/session";
import { drainOutboxAction, retryOutboxAction } from "./actions";

const EVENT_LABEL: Record<string, string> = {
  "notification.email.v1": "Bildirim e-postası",
  "user.invited.v1": "Davet / şifre sıfırlama",
  "lead.submitted.v1": "Rapor talebi",
  "quote.sent.v1": "Teklif gönderimi",
  "quote.accepted.v1": "Teklif onayı (ekip)",
  "registration.status_changed.v1": "Kuruluş adımı",
  "shipment.status_changed.v1": "Sevkiyat aşaması",
  "invoice.issued.v1": "Fatura",
  "account.deletion_requested.v1": "Hesap silme (ekip)",
};

const PROVIDER_LABEL = {
  smtp: "SMTP",
  resend: "Resend",
  postmark: "Postmark",
  mock: "Mock (gönderim yok)",
} as const;

export const metadata = { title: "Ayarlar" };

/** Salt okunur sistem durumu. Gizli değerler gösterilmez; yalnız "tanımlı mı" bilgisi. */
export default async function Settings() {
  await requireStaff("audit.read");
  const [pending, failed, lastProcessed, failedRows, waiting] = await Promise.all([
    db().outboxEvent.count({ where: { processedAt: null, attempts: { lt: 5 } } }),
    db().outboxEvent.count({ where: { processedAt: null, attempts: { gte: 5 } } }),
    db().outboxEvent.findFirst({
      where: { processedAt: { not: null } },
      orderBy: { processedAt: "desc" },
      select: { processedAt: true },
    }),
    db().outboxEvent.findMany({
      where: { processedAt: null, attempts: { gte: 5 } },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, type: true, lastError: true, createdAt: true },
    }),
    db().outboxEvent.count({
      where: { processedAt: null, attempts: { gt: 0, lt: 5 }, nextAttemptAt: { gt: new Date() } },
    }),
  ]);
  const provider = mailProvider();
  const live = env.integrationsMode === "live";
  const set = (v?: string) =>
    v ? <Badge tone="green">Tanımlı</Badge> : <Badge tone="amber">Tanımlı değil</Badge>;
  return (
    <>
      <PageHeader
        title="Ayarlar"
        desc="Sistem yapılandırması ortam değişkenleri ve kod üzerinden yönetilir; bu sayfa durumu gösterir."
      />
      <div className="grid grid-2">
        <Card title="Genel">
          <dl className="kv">
            <dt>Marka</dt>
            <dd>{brand.name}</dd>
            <dt>Alan adı</dt>
            <dd>
              {brand.domain} <Badge tone="amber">Karar bekliyor</Badge>
            </dd>
            <dt>Fiyat listesi</dt>
            <dd>
              {PRICE_LIST_VERSION} <Link href="/fiyatlar">Sitede gör</Link>
            </dd>
            <dt>Ortam</dt>
            <dd>
              {isDemo() ? (
                <Badge tone="amber">Demo ortamı</Badge>
              ) : env.isProd ? (
                <Badge tone="green">Üretim</Badge>
              ) : (
                <Badge>Geliştirme</Badge>
              )}
            </dd>
          </dl>
        </Card>
        <Card title="Entegrasyonlar">
          <dl className="kv">
            <dt>Amazon.de / eBay.de</dt>
            <dd>
              {live ? (
                <Badge tone="green">Canlı API</Badge>
              ) : (
                <Badge tone="amber">Demo modu (örnek veri)</Badge>
              )}
            </dd>
            <dt>Ödeme sağlayıcı</dt>
            <dd>
              <Badge>Bağlı değil</Badge>{" "}
              <span className="muted" style={{ fontSize: 13 }}>
                Faturalar banka havalesiyle ödenir; ödeme ekipçe işaretlenir.
              </span>
            </dd>
            <dt>E-posta sağlayıcısı</dt>
            <dd>
              {provider === "mock" ? (
                <Badge tone="amber">{PROVIDER_LABEL.mock}</Badge>
              ) : (
                <Badge tone="green">{PROVIDER_LABEL[provider]}</Badge>
              )}
            </dd>
            <dt>Google Tag Manager</dt>
            <dd>{set(env.gtmId)}</dd>
            <dt>Meta Conversions API</dt>
            <dd>{set(process.env.META_CAPI_TOKEN)}</dd>
            <dt>Turnstile (form koruması)</dt>
            <dd>{set(env.turnstileSecret)}</dd>
            <dt>Dosya depolama</dt>
            <dd>
              {process.env.STORAGE_DRIVER === "blob" ? (
                <Badge tone="green">Vercel Blob (özel)</Badge>
              ) : process.env.STORAGE_DRIVER === "s3" ? (
                <Badge tone="green">S3 (AB)</Badge>
              ) : process.env.VERCEL ? (
                <Badge tone="red">Geçici disk — dosyalar kalıcı değil</Badge>
              ) : (
                <Badge>Yerel disk</Badge>
              )}
            </dd>
            <dt>Virüs taraması</dt>
            <dd>
              {process.env.CLAMAV_HOST ? (
                <Badge tone="green">ClamAV</Badge>
              ) : process.env.CLOUDMERSIVE_API_KEY ? (
                <Badge tone="green">Cloudmersive</Badge>
              ) : (
                <Badge tone="amber">Tanımlı değil</Badge>
              )}
            </dd>
          </dl>
        </Card>
        <Card
          title="Olay kuyruğu (e-posta ve bildirimler)"
          action={
            <form action={drainOutboxAction}>
              <Submit className="btn btn-o btn-sm" pendingText="İşleniyor…">
                Şimdi işle
              </Submit>
            </form>
          }
        >
          <dl className="kv">
            <dt>İşleyen</dt>
            <dd>
              {outboxRunner() === "web"
                ? "Web uygulaması (istek sonrası + günlük cron)"
                : "Ayrı worker süreci"}
            </dd>
            <dt>Bekleyen</dt>
            <dd>
              {pending}
              {waiting > 0 && (
                <span className="muted" style={{ fontSize: 13 }}>
                  {" "}
                  · {waiting} tanesi yeniden deneme beklemesinde
                </span>
              )}
            </dd>
            <dt>Başarısız (5 deneme)</dt>
            <dd>{failed > 0 ? <Badge tone="red">{failed}</Badge> : 0}</dd>
            <dt>Son işlenen</dt>
            <dd>{lastProcessed?.processedAt?.toLocaleString("tr-TR") ?? "—"}</dd>
          </dl>
        </Card>
        <Card title="Güvenlik">
          <dl className="kv">
            <dt>Oturum süresi</dt>
            <dd>{SESSION_DAYS} gün</dd>
            <dt>Hareketsizlik</dt>
            <dd>{SESSION_IDLE_MINUTES} dakika</dd>
            <dt>2FA</dt>
            <dd>Ekip ve firma yöneticileri için zorunlu</dd>
            <dt>Personel</dt>
            <dd>
              <Link href="/admin/personel">Personel ve yetkiler</Link>
            </dd>
          </dl>
        </Card>
      </div>
      {failedRows.length > 0 && (
        <Card
          title={`Başarısız e-postalar (${failed})`}
          action={
            <form action={retryOutboxAction}>
              <Submit className="btn btn-o btn-sm" pendingText="Deneniyor…">
                Tümünü yeniden dene
              </Submit>
            </form>
          }
        >
          <div className="tw">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Olay</th>
                  <th>Oluşturma</th>
                  <th>Son hata</th>
                  <th aria-label="İşlem" />
                </tr>
              </thead>
              <tbody>
                {failedRows.map((r) => (
                  <tr key={r.id}>
                    <td>{EVENT_LABEL[r.type] ?? r.type}</td>
                    <td>{r.createdAt.toLocaleString("tr-TR")}</td>
                    <td className="muted" style={{ fontSize: 13, maxWidth: 420 }}>
                      {(r.lastError ?? "—").slice(0, 160)}
                    </td>
                    <td>
                      <form action={retryOutboxAction}>
                        <input type="hidden" name="id" value={r.id} />
                        <Submit className="btn btn-o btn-sm" pendingText="…">
                          Yeniden dene
                        </Submit>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
