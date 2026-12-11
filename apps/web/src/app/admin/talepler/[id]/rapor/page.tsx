import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CHANNELS,
  COMPANY_MODELS,
  REPORT_DISCLAIMER,
  viewReport,
} from "@avrupadasat/core/eligibility";
import { RESEARCH_TOPICS, normalizeGtip } from "@avrupadasat/core/import-check";
import { SCENARIOS } from "@avrupadasat/core/offer";
import { formatEur } from "@avrupadasat/core/pricing";
import { fmtDate } from "@/components/AppShell";
import { Submit } from "@/components/Submit";
import { db } from "@/server/db";
import { contentOf } from "@/server/eligibility";
import { requireStaff } from "@/server/session";
import { openReportAction, researchReportAction, saveReportAction } from "../../../report-actions";
import { SendReport } from "./SendReport";

export const metadata = { title: "Uygunluk raporu" };

const CATS = [
  ["tekstil", "Tekstil ve ev tekstili"],
  ["mobilya", "Mobilya"],
  ["ev-mutfak", "Ev ve mutfak"],
  ["elektronik", "Elektronik"],
  ["kozmetik", "Kozmetik"],
  ["gida", "Gıda"],
  ["oyuncak", "Oyuncak"],
  ["diger", "Diğer"],
] as const;

const LEVEL = {
  gerekli: ["Gerekli", "red"],
  muhtemel: ["Muhtemel", "warn"],
  kontrol: ["Kontrol", ""],
};
const euro = (c: number) => (c / 100).toLocaleString("de-DE", { maximumFractionDigits: 2 });

export default async function ReportEditor({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ hata?: string; kaydedildi?: string; arastirma?: string }>;
}) {
  await requireStaff("lead.write");
  const { id } = await params;
  const { hata, kaydedildi, arastirma } = await searchParams;
  const lead = await db().lead.findUnique({
    where: { id },
    include: { reports: { orderBy: { version: "desc" } } },
  });
  if (!lead) notFound();
  const r = lead.reports[0];
  if (!r)
    return (
      <>
        <p>
          <Link href={`/admin/talepler/${id}`}>← {lead.companyName}</Link>
        </p>
        <h1>Uygunluk raporu</h1>
        <form action={openReportAction}>
          <input type="hidden" name="leadId" value={id} />
          <Submit>Taslak oluştur</Submit>
        </form>
      </>
    );
  const c = contentOf(r);
  const v = viewReport(c);
  const draft = r.status === "DRAFT";
  const chk = (name: string, label: string, checked: boolean) => (
    <label className="check">
      <input type="checkbox" name={name} defaultChecked={checked} disabled={!draft} />{" "}
      <span>{label}</span>
    </label>
  );
  return (
    <>
      <p>
        <Link href={`/admin/talepler/${id}`}>← {lead.companyName}</Link>
      </p>
      <h1>
        Uygunluk raporu · sürüm {r.version}{" "}
        <span className={`tag ${draft ? "warn" : "ok"}`}>{draft ? "Taslak" : "Gönderildi"}</span>
      </h1>
      {hata && <p className="alert-err">{hata}</p>}
      {kaydedildi && <p className="alert-info">Kaydedildi.</p>}
      {arastirma && (
        <p className="alert-info">
          Araştırma tamamlandı: {arastirma} madde. Kontrol edip müşteriye gösterilecekleri
          &quot;Rapora ekle&quot; ile işaretleyin.
        </p>
      )}
      {!draft && (
        <div className="card" style={{ marginBottom: 16 }}>
          <p style={{ marginTop: 0 }}>
            Gönderildi: {r.sentAt && fmtDate(r.sentAt, true)} · Bağlantı geçerliliği:{" "}
            {r.tokenExpiresAt && fmtDate(r.tokenExpiresAt)} ·{" "}
            {r.viewedAt ? `Müşteri açtı: ${fmtDate(r.viewedAt, true)}` : "Müşteri henüz açmadı"}
          </p>
          <form action={openReportAction}>
            <input type="hidden" name="leadId" value={id} />
            <Submit>Düzeltme için yeni sürüm aç</Submit>
          </form>
        </div>
      )}
      <p>
        <a href={`/admin/talepler/${id}/rapor/pdf`} target="_blank" rel="noreferrer">
          PDF önizleme
        </a>
      </p>

      <form action={saveReportAction} className="form">
        <input type="hidden" name="id" value={r.id} />
        <input type="hidden" name="leadId" value={id} />
        <fieldset className="card" disabled={!draft}>
          <legend>Ürün ve GTİP</legend>
          <div className="field">
            <label htmlFor="productDescription">Ürün tanımı</label>
            <input
              id="productDescription"
              name="productDescription"
              maxLength={500}
              placeholder="ör. Pamuklu nevresim takımı, çift kişilik"
              defaultValue={c.product?.description ?? ""}
            />
          </div>
          <div className="g2">
            <div className="field">
              <label htmlFor="gtip">GTİP (4–12 hane)</label>
              <input
                id="gtip"
                name="gtip"
                maxLength={20}
                inputMode="numeric"
                placeholder="ör. 6302.21.00.00.00"
                defaultValue={c.product?.gtip ?? ""}
              />
            </div>
            <div className="field">
              <label htmlFor="material">Malzeme / bileşim</label>
              <input
                id="material"
                name="material"
                maxLength={300}
                defaultValue={c.product?.material ?? ""}
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="productUse">Kullanım alanı</label>
            <input
              id="productUse"
              name="productUse"
              maxLength={300}
              defaultValue={c.product?.use ?? ""}
            />
          </div>
          {c.tariff ? (
            <div className="muted" style={{ fontSize: 13 }}>
              <b>
                TARIC {c.tariff.code}
                {!c.tariff.declarable && " (beyan edilebilir alt kod seçilmeli)"}
              </b>
              : {c.tariff.description}
              <br />
              Türkiye için vergi:{" "}
              {c.tariff.headline
                ? `${c.tariff.headline.duty} — ${c.tariff.headline.basis}`
                : "bulunamadı"}
              {c.tariff.thirdCountryDuty && ` · Genel oran: ${c.tariff.thirdCountryDuty}`}
              {c.tariff.defence.length > 0 && (
                <>
                  <br />
                  <span className="tag red">Ticaret savunma önlemi</span>{" "}
                  {c.tariff.defence.map((d) => `${d.label}: ${d.duty}`).join(" · ")}
                </>
              )}
              {c.tariff.controls.length > 0 && (
                <>
                  <br />
                  Kontroller: {c.tariff.controls.map((x) => x.label).join(" · ")}
                </>
              )}
              <br />
              Veri: {c.tariff.dataMonth}
            </div>
          ) : (
            c.product?.gtip && (
              <p className="alert-err" style={{ fontSize: 13 }}>
                {normalizeGtip(c.product.gtip)
                  ? "GTİP tarife verisinde bulunamadı; numarayı kontrol edin."
                  : "GTİP biçimi geçersiz: 4–12 rakam girin (nokta ve boşluk olabilir)."}
              </p>
            )
          )}
          <p className="muted" style={{ fontSize: 13 }}>
            Kaydedince GTİP&apos;e göre TARIC özeti, gümrük oranı (boşsa) ve ürüne özel kontrol
            maddeleri otomatik güncellenir.
          </p>
        </fieldset>

        <fieldset className="card" disabled={!draft}>
          <legend>Ürün ve satış bilgileri</legend>
          <div className="g2">
            <div className="field">
              <label htmlFor="category">Kategori</label>
              <select id="category" name="category" defaultValue={c.answers.category}>
                {CATS.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="buyers">Alıcılar</label>
              <select id="buyers" name="buyers" defaultValue={c.answers.buyers}>
                <option value="B2C">Tüketici (B2C)</option>
                <option value="B2B">Firma (B2B)</option>
                <option value="both">İkisi de</option>
              </select>
            </div>
          </div>
          <div className="row">
            {chk("electric", "Elektrikli", c.answers.electric)}
            {chk("battery", "Pil içeriyor", c.answers.battery)}
            {chk("foodContact", "Gıdayla temas", c.answers.foodContact)}
            {chk("stockInGermany", "Almanya'da stok", c.answers.stockInGermany)}
          </div>
          <p className="muted" style={{ fontSize: 13 }}>
            Kontrol listesi bu yanıtlardan kaydederken yeniden üretilir.
          </p>
        </fieldset>

        <fieldset className="card" disabled={!draft}>
          <legend>Gümrük tahmini (örnek sevkiyat)</legend>
          <div className="g2">
            <div className="field">
              <label htmlFor="goodsValue">Mal değeri (€)</label>
              <input
                id="goodsValue"
                name="goodsValue"
                inputMode="decimal"
                defaultValue={euro(c.customs.goodsValueCents)}
              />
            </div>
            <div className="field">
              <label htmlFor="freight">Navlun + sigorta (€)</label>
              <input
                id="freight"
                name="freight"
                inputMode="decimal"
                defaultValue={euro(c.customs.freightCents)}
              />
            </div>
            <div className="field">
              <label htmlFor="dutyRatePct">Gümrük vergisi oranı % (TARIC; bilinmiyorsa boş)</label>
              <input
                id="dutyRatePct"
                name="dutyRatePct"
                inputMode="decimal"
                defaultValue={c.customs.dutyRatePct ?? ""}
              />
            </div>
            <div className="field">
              {chk("reducedVat", "İndirimli ithalat KDV'si (%7)", c.customs.reducedVat)}
            </div>
          </div>
          <p className="muted" style={{ fontSize: 13 }}>
            Gümrük kıymeti {formatEur(v.customs.customsValueCents)} · vergi{" "}
            {v.customs.dutyCents === null ? "—" : formatEur(v.customs.dutyCents)} · ithalat
            KDV&apos;si{" "}
            {v.customs.importVatCents === null ? "—" : formatEur(v.customs.importVatCents)}
          </p>
        </fieldset>

        <fieldset className="card" disabled={!draft}>
          <legend>Şirket modeli ve kanallar</legend>
          <div className="field">
            <label htmlFor="companyModel">Önerilen model</label>
            <select id="companyModel" name="companyModel" defaultValue={c.companyModel}>
              {Object.entries(COMPANY_MODELS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="companyReason">Gerekçe</label>
            <textarea
              id="companyReason"
              name="companyReason"
              rows={3}
              maxLength={1000}
              defaultValue={c.companyReason}
            />
          </div>
          {(Object.keys(CHANNELS) as (keyof typeof CHANNELS)[]).map((code) => {
            const cur = c.channels.find((x) => x.code === code);
            return (
              <div key={code} className="field">
                {chk(`ch_${code}`, CHANNELS[code], !!cur)}
                <input
                  name={`chr_${code}`}
                  aria-label={`${CHANNELS[code]} gerekçesi`}
                  maxLength={300}
                  defaultValue={cur?.reason ?? ""}
                />
              </div>
            );
          })}
        </fieldset>

        <fieldset className="card" disabled={!draft}>
          <legend>Aylık maliyet varsayımları</legend>
          <div className="g2">
            <div className="field">
              <label htmlFor="pallets">Palet</label>
              <input
                id="pallets"
                name="pallets"
                type="number"
                min={0}
                defaultValue={c.cost.pallets}
              />
            </div>
            <div className="field">
              <label htmlFor="ordersPerMonth">Aylık sipariş</label>
              <input
                id="ordersPerMonth"
                name="ordersPerMonth"
                type="number"
                min={0}
                defaultValue={c.cost.ordersPerMonth}
              />
            </div>
            <div className="field">
              <label htmlFor="skus">Ürün çeşidi (SKU)</label>
              <input id="skus" name="skus" type="number" min={0} defaultValue={c.cost.skus} />
            </div>
          </div>
          <div className="row">
            {chk("marketplace", "Pazaryeri yönetimi", c.cost.marketplace)}
            {chk("customerService", "Almanca müşteri hizmetleri", c.cost.customerService)}
            {chk("accounting", "Muhasebe", c.cost.accounting)}
          </div>
          <p className="muted" style={{ fontSize: 13 }}>
            Tahmin: {formatEur(v.monthly.total)}/ay ({v.packageName})
          </p>
        </fieldset>

        <fieldset className="card" disabled={!draft} id="teklif">
          <legend>Teklif senaryoları, taşıma ve birim ekonomi</legend>
          <div className="field">
            <label htmlFor="offerRecommended">Önerilen senaryo</label>
            <select
              id="offerRecommended"
              name="offerRecommended"
              defaultValue={c.offer?.recommended ?? ""}
            >
              <option value="">— Senaryo bölümü gösterilmesin —</option>
              {Object.entries(SCENARIOS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div className="g2">
            <div className="field">
              <label htmlFor="shipmentsPerYear">Yıllık sevkiyat (TR → DE)</label>
              <input
                id="shipmentsPerYear"
                name="shipmentsPerYear"
                type="number"
                min={0}
                defaultValue={c.offer?.shipmentsPerYear ?? 4}
              />
            </div>
            <div className="field">
              <label htmlFor="palletsPerShipment">Sevkiyat başına palet</label>
              <input
                id="palletsPerShipment"
                name="palletsPerShipment"
                type="number"
                min={0}
                defaultValue={c.offer?.palletsPerShipment ?? 5}
              />
            </div>
            <div className="field">
              <label htmlFor="freightPerPallet">Nakliye, palet başı € (nakliyeci teklifi)</label>
              <input
                id="freightPerPallet"
                name="freightPerPallet"
                inputMode="decimal"
                placeholder="boş = bilinmiyor"
                defaultValue={
                  c.offer?.freightPerPalletCents == null ? "" : euro(c.offer.freightPerPalletCents)
                }
              />
            </div>
            <div className="field">
              <label htmlFor="brokerPerShipment">Gümrük müşaviri, sevkiyat başı €</label>
              <input
                id="brokerPerShipment"
                name="brokerPerShipment"
                inputMode="decimal"
                placeholder="boş = bilinmiyor"
                defaultValue={
                  c.offer?.brokerPerShipmentCents == null
                    ? ""
                    : euro(c.offer.brokerPerShipmentCents)
                }
              />
            </div>
            <div className="field">
              <label htmlFor="transitNote">Taşıma süresi (nakliyeciden)</label>
              <input
                id="transitNote"
                name="transitNote"
                maxLength={100}
                placeholder="ör. 5–7 iş günü"
                defaultValue={c.offer?.transitNote ?? ""}
              />
            </div>
          </div>
          <div className="g2">
            <div className="field">
              <label htmlFor="sellGross">Almanya satış fiyatı € (KDV dahil)</label>
              <input
                id="sellGross"
                name="sellGross"
                inputMode="decimal"
                defaultValue={euro(c.offer?.sellGrossCents ?? 0)}
              />
            </div>
            <div className="field">
              <label htmlFor="unitCost">Birim maliyet € (depoya gelmiş)</label>
              <input
                id="unitCost"
                name="unitCost"
                inputMode="decimal"
                defaultValue={euro(c.offer?.unitCostCents ?? 0)}
              />
            </div>
            <div className="field">
              <label htmlFor="shipToBuyer">Alıcıya kargo € (net)</label>
              <input
                id="shipToBuyer"
                name="shipToBuyer"
                inputMode="decimal"
                defaultValue={euro(c.offer?.shipToBuyerCents ?? 0)}
              />
            </div>
          </div>
          {v.offer && (
            <table className="tbl" style={{ fontSize: 13, marginTop: 8 }}>
              <thead>
                <tr>
                  <th>Senaryo</th>
                  <th>Hizmet</th>
                  <th>Aylık</th>
                  <th>İlk yıl (tahmini)</th>
                  <th>Eksik kalem</th>
                </tr>
              </thead>
              <tbody>
                {v.offer.scenarios.map((x) => (
                  <tr key={x.code}>
                    <td>
                      {x.name}
                      {x.code === c.offer?.recommended && (
                        <>
                          {" "}
                          <span className="tag ok">Önerilen</span>
                        </>
                      )}
                    </td>
                    <td>{x.serviceCents === null ? "—" : formatEur(x.serviceCents)}</td>
                    <td>{formatEur(x.monthlyCents)}</td>
                    <td>
                      {formatEur(x.firstYear.minCents)}
                      {x.firstYear.maxCents !== x.firstYear.minCents &&
                        ` – ${formatEur(x.firstYear.maxCents)}`}
                    </td>
                    <td className="muted">{x.missing.join(", ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="muted" style={{ fontSize: 12 }}>
            Fiyatı girilmeyen kalemler toplama katılmaz ve müşteriye &quot;teklifte belirlenir&quot;
            olarak gösterilir. İthalat KDV&apos;si toplamlara dahil değildir.
          </p>
        </fieldset>

        <fieldset className="card" disabled={!draft} id="arastirma">
          <legend>Yapay zekâ araştırması (ekip onaylı)</legend>
          {c.research ? (
            <>
              <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
                {fmtDate(new Date(c.research.at), true)} · {c.research.model}
                {c.research.demo && (
                  <>
                    {" "}
                    <span className="tag warn">Demo — gerçek araştırma değil</span>
                  </>
                )}{" "}
                · Yalnız &quot;Rapora ekle&quot; işaretli maddeler müşteriye görünür. Metni
                düzenleyebilirsiniz.
              </p>
              <input type="hidden" name="research_count" value={c.research.items.length} />
              {c.research.items.map((it, i) => (
                <div key={i} className="card" style={{ marginBottom: 10 }}>
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    {chk(`ri_${i}_include`, "Rapora ekle", it.include)}
                    <span className="muted" style={{ fontSize: 12 }}>
                      {RESEARCH_TOPICS[it.topic]}
                    </span>
                  </div>
                  <div className="g2">
                    <div className="field">
                      <input
                        name={`ri_${i}_title`}
                        aria-label="Başlık"
                        maxLength={200}
                        defaultValue={it.title}
                      />
                    </div>
                    <div className="field">
                      <select name={`ri_${i}_level`} aria-label="Düzey" defaultValue={it.level}>
                        <option value="gerekli">Gerekli</option>
                        <option value="muhtemel">Muhtemel</option>
                        <option value="kontrol">Kontrol</option>
                      </select>
                    </div>
                  </div>
                  <textarea
                    name={`ri_${i}_finding`}
                    aria-label="Bulgu"
                    rows={3}
                    maxLength={1200}
                    defaultValue={it.finding}
                  />
                  <p className="muted" style={{ fontSize: 12, margin: "4px 0 0" }}>
                    Kaynak:{" "}
                    {it.sources.length
                      ? it.sources.map((s, k) => (
                          <span key={k}>
                            {k > 0 && " · "}
                            <a href={s.url} target="_blank" rel="noreferrer noopener">
                              {s.title}
                            </a>
                          </span>
                        ))
                      : "yok — müşteriye göstermeden önce doğrulayın"}
                  </p>
                </div>
              ))}
              {c.research.openQuestions.length > 0 && (
                <div>
                  <b>Müşteriye sorulacaklar</b>
                  <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                    {c.research.openQuestions.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <p className="muted" style={{ marginTop: 0 }}>
              Ürün tanımı veya GTİP girildikten sonra yapay zekâ resmî kaynaklarda (Zoll, AB, IHK
              vb.) ürüne özel mevzuatı ve ithalat şartlarını araştırır. Sonuç taslaktır; ekip
              onaylamadan müşteriye gitmez.
            </p>
          )}
          {draft && (
            <button
              type="submit"
              className="btn secondary"
              formAction={researchReportAction}
              style={{ marginTop: 8 }}
            >
              {c.research
                ? "Yeniden araştır (mevcut bulguların yerine geçer)"
                : "Yapay zekâ ile araştır"}
            </button>
          )}
          {draft && (
            <p className="muted" style={{ fontSize: 12, margin: "6px 0 0" }}>
              Önce formdaki değişiklikler kaydedilir. Araştırma 1–3 dakika sürebilir; sayfadan
              ayrılmayın.
            </p>
          )}
        </fieldset>

        <fieldset className="card" disabled={!draft}>
          <legend>Özet (müşteriye görünür, zorunlu)</legend>
          <textarea
            name="summary"
            aria-label="Özet"
            rows={6}
            maxLength={4000}
            defaultValue={c.summary}
          />
        </fieldset>
        {draft && <Submit>Kaydet</Submit>}
      </form>

      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Kontrol listesi ({c.checklist.length})</h3>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {c.checklist.map((i) => (
            <li key={i.id}>
              {i.title} <span className={`tag ${LEVEL[i.level][1]}`}>{LEVEL[i.level][0]}</span>
            </li>
          ))}
        </ul>
        <p className="muted" style={{ fontSize: 12 }}>
          {REPORT_DISCLAIMER}
        </p>
      </div>
      <div style={{ marginTop: 16 }}>
        <SendReport id={r.id} leadId={id} draft={draft} />
      </div>
    </>
  );
}
