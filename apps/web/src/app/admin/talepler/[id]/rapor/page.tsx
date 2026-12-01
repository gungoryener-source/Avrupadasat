import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CHANNELS,
  COMPANY_MODELS,
  REPORT_DISCLAIMER,
  viewReport,
} from "@avrupadasat/core/eligibility";
import { formatEur } from "@avrupadasat/core/pricing";
import { fmtDate } from "@/components/AppShell";
import { Submit } from "@/components/Submit";
import { db } from "@/server/db";
import { contentOf } from "@/server/eligibility";
import { requireStaff } from "@/server/session";
import { openReportAction, saveReportAction } from "../../../report-actions";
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
  searchParams: Promise<{ hata?: string; kaydedildi?: string }>;
}) {
  await requireStaff("lead.write");
  const { id } = await params;
  const { hata, kaydedildi } = await searchParams;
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
      {draft && (
        <div style={{ marginTop: 16 }}>
          <SendReport id={r.id} leadId={id} />
        </div>
      )}
    </>
  );
}
