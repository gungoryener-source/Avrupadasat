import type { Metadata } from "next";
import Link from "next/link";
import {
  CHANNELS,
  COMPANY_MODELS,
  REPORT_DISCLAIMER,
  viewReport,
} from "@avrupadasat/core/eligibility";
import { RESEARCH_TOPICS } from "@avrupadasat/core/import-check";
import { SCENARIO_NOTES, freightOf } from "@avrupadasat/core/offer";
import { formatEur } from "@avrupadasat/core/pricing";
import { Logo } from "@avrupadasat/ui";
import { fmtDate } from "@/components/AppShell";
import { contentOf, reportByToken } from "@/server/eligibility";
import { ScenarioRequest } from "./ScenarioRequest";

export const metadata: Metadata = {
  title: "Avrupa Uygunluk Raporunuz",
  robots: { index: false, follow: false },
};

const LEVEL = {
  gerekli: ["Gerekli", "red"],
  muhtemel: ["Muhtemelen gerekli", "warn"],
  kontrol: ["Kontrol edilmeli", ""],
} as const;

export default async function PublicReport({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = await reportByToken(token, true);
  if (!r)
    return (
      <main className="wrap" style={{ maxWidth: 820, padding: "36px 20px" }}>
        <Logo />
        <div className="card" style={{ marginTop: 24 }}>
          <h1 style={{ marginTop: 0 }}>Rapor bulunamadı</h1>
          <p className="muted">
            Bağlantının süresi dolmuş veya geçersiz olabilir. Yeni bir bağlantı için bize yazın.
          </p>
        </div>
      </main>
    );
  const v = viewReport(contentOf(r));
  const c = v.content;
  let sec = 0;
  const n = () => ++sec;
  const allSources = [
    ...new Map(v.findings.flatMap((f) => f.sources).map((s) => [s.url, s])).values(),
  ];
  return (
    <main className="wrap" style={{ maxWidth: 820, padding: "36px 20px" }}>
      <Logo />
      <div className="card" style={{ marginTop: 24 }}>
        <div className="k">Avrupa Uygunluk Raporu · sürüm {r.version}</div>
        <h1 style={{ margin: "6px 0 4px" }}>{r.lead.companyName}</h1>
        <p className="muted">
          {r.sentAt && fmtDate(r.sentAt)} · Bağlantı {r.tokenExpiresAt && fmtDate(r.tokenExpiresAt)}{" "}
          tarihine kadar geçerli · <a href={`/rapor/${token}/pdf`}>PDF olarak indir</a>
        </p>
        {c.summary && (
          <section>
            <h2>Özet</h2>
            {c.summary.split(/\n{2,}/).map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </section>
        )}
        {(c.product?.description || c.tariff) && (
          <section>
            <h2>{n()}. Ürün ve gümrük tarifesi</h2>
            <dl className="kv">
              {c.product?.description && (
                <>
                  <dt>Ürün</dt>
                  <dd>{c.product.description}</dd>
                </>
              )}
              {c.product?.gtip && (
                <>
                  <dt>GTİP</dt>
                  <dd>{c.product.gtip}</dd>
                </>
              )}
              {c.tariff && (
                <>
                  <dt>AB tarife kodu (TARIC)</dt>
                  <dd>
                    {c.tariff.code} — {c.tariff.description}
                  </dd>
                  <dt>Türkiye menşeli ürün için gümrük vergisi</dt>
                  <dd>
                    {c.tariff.headline
                      ? `${c.tariff.headline.duty} (${c.tariff.headline.basis})`
                      : "Gümrük müşaviriyle netleştirilecek"}
                  </dd>
                  {c.tariff.defence.length > 0 && (
                    <>
                      <dt>Ek önlemler</dt>
                      <dd>{c.tariff.defence.map((d) => `${d.label}: ${d.duty}`).join(" · ")}</dd>
                    </>
                  )}
                  {c.tariff.controls.length > 0 && (
                    <>
                      <dt>İstenebilecek belge ve kontroller</dt>
                      <dd>{c.tariff.controls.map((x) => x.label).join(" · ")}</dd>
                    </>
                  )}
                </>
              )}
            </dl>
            {c.tariff && (
              <p className="muted" style={{ fontSize: 13 }}>
                Kaynak: Avrupa Komisyonu TARIC verisi ({c.tariff.dataMonth}). Kesin sınıflandırma
                gümrük müşaviri veya bağlayıcı tarife bilgisiyle yapılır.
              </p>
            )}
          </section>
        )}
        <section>
          <h2>{n()}. Uyum kontrol listesi</h2>
          <ul style={{ paddingLeft: 18 }}>
            {c.checklist.map((i) => (
              <li key={i.id} style={{ marginBottom: 8 }}>
                <b>{i.title}</b>{" "}
                <span className={`tag ${LEVEL[i.level][1]}`}>{LEVEL[i.level][0]}</span>
                <br />
                <span className="muted">{i.why}</span>
              </li>
            ))}
          </ul>
        </section>
        {v.findings.length > 0 && (
          <section>
            <h2>{n()}. Ürüne özel araştırma bulguları</h2>
            <p className="muted" style={{ fontSize: 13 }}>
              Resmî kaynaklarda yapılan araştırmanın uzmanlarımızca kontrol edilmiş özeti.
            </p>
            <ul style={{ paddingLeft: 18 }}>
              {v.findings.map((f, i) => (
                <li key={i} style={{ marginBottom: 10 }}>
                  <b>{f.title}</b>{" "}
                  <span className={`tag ${LEVEL[f.level][1]}`}>{LEVEL[f.level][0]}</span>{" "}
                  <span className="muted" style={{ fontSize: 12 }}>
                    {RESEARCH_TOPICS[f.topic]}
                  </span>
                  <br />
                  <span>{f.finding}</span>
                  {f.sources.length > 0 && (
                    <>
                      <br />
                      <span className="muted" style={{ fontSize: 12 }}>
                        Kaynak:{" "}
                        {f.sources.map((s, k) => (
                          <span key={k}>
                            {k > 0 && " · "}
                            <a href={s.url} target="_blank" rel="noreferrer noopener">
                              {s.title}
                            </a>
                          </span>
                        ))}
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        <section>
          <h2>{n()}. Almanya ithalat adımları</h2>
          <ol style={{ paddingLeft: 18 }}>
            {v.steps.map((st, i) => (
              <li key={i} style={{ marginBottom: 8 }}>
                <b>{st.title}</b>
                <br />
                <span className="muted">{st.detail}</span>
              </li>
            ))}
          </ol>
        </section>
        <section>
          <h2>{n()}. Tahmini gümrük ve ithalat KDV&apos;si</h2>
          {c.customs.goodsValueCents === 0 ? (
            <p className="muted">
              Örnek sevkiyat mal değeri henüz girilmedi; tahmini görüşmede birlikte yapalım.
            </p>
          ) : (
            <dl className="kv">
              <dt>Gümrük kıymeti (mal + navlun/sigorta)</dt>
              <dd>{formatEur(v.customs.customsValueCents)}</dd>
              <dt>Gümrük vergisi</dt>
              <dd>
                {v.customs.dutyCents === null
                  ? "GTİP kodu netleşince hesaplanacak"
                  : `${formatEur(v.customs.dutyCents)} (%${c.customs.dutyRatePct})`}
              </dd>
              <dt>İthalat KDV&apos;si (tahmini, %{v.customs.importVatPct})</dt>
              <dd>
                {v.customs.importVatCents === null ? "—" : formatEur(v.customs.importVatCents)}
              </dd>
            </dl>
          )}
        </section>
        <section>
          <h2>{n()}. Önerilen şirket modeli</h2>
          <p>
            <b>{COMPANY_MODELS[c.companyModel]}</b>
          </p>
          <p>{c.companyReason}</p>
        </section>
        <section>
          <h2>{n()}. Satış kanalı önerisi</h2>
          <ul style={{ paddingLeft: 18 }}>
            {c.channels.map((ch) => (
              <li key={ch.code}>
                <b>{CHANNELS[ch.code]}</b> — {ch.reason}
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h2>{n()}. Tahmini aylık maliyet</h2>
          <dl className="kv">
            <dt>Depolama ({c.cost.pallets} palet)</dt>
            <dd>{formatEur(v.monthly.storage)}</dd>
            <dt>Toplama ve paketleme ({c.cost.ordersPerMonth} sipariş)</dt>
            <dd>{formatEur(v.monthly.pickPack)}</dd>
            <dt>{v.packageName} paketi</dt>
            <dd>{formatEur(v.monthly.subscription)}</dd>
            {v.monthly.extras > 0 && (
              <>
                <dt>Ek hizmetler</dt>
                <dd>{formatEur(v.monthly.extras)}</dd>
              </>
            )}
            <dt>
              <b>Aylık toplam (KDV hariç)</b>
            </dt>
            <dd>
              <b>{formatEur(v.monthly.total)}</b>
            </dd>
          </dl>
          <p className="muted" style={{ fontSize: 13 }}>
            Kargo ücretleri ve kuruluş masrafları dahil değildir.
          </p>
        </section>
        {v.offer && c.offer && (
          <>
            <section>
              <h2>{n()}. Senaryolar ve ilk yıl tahmini maliyet</h2>
              <p className="muted" style={{ fontSize: 13 }}>
                Aylık hizmet bedeli üç senaryoda aynıdır; fark şirket kuruluşu veya vergi
                kaydındadır. İthalat KDV&apos;si dahil değildir (KDV kaydınız varsa genellikle
                indirilir).
              </p>
              <div className="g2" style={{ gap: 12 }}>
                {v.offer.scenarios.map((x) => (
                  <div
                    key={x.code}
                    className="card"
                    style={
                      x.code === c.offer!.recommended
                        ? { outline: "2px solid var(--red, #c8102e)" }
                        : {}
                    }
                  >
                    <h3 style={{ marginTop: 0 }}>
                      {x.name}
                      {x.code === c.offer!.recommended && (
                        <>
                          {" "}
                          <span className="tag ok">Önerimiz</span>
                        </>
                      )}
                    </h3>
                    <dl className="kv">
                      <dt>Hizmet ücreti (tek seferlik)</dt>
                      <dd>
                        {x.serviceCents === null
                          ? "Teklifte belirlenir"
                          : formatEur(x.serviceCents)}
                      </dd>
                      {x.thirdParty.maxCents > 0 && (
                        <>
                          <dt>Noter, sicil ve Türkiye masrafları (tahmini)</dt>
                          <dd>
                            {formatEur(x.thirdParty.minCents)} – {formatEur(x.thirdParty.maxCents)}
                          </dd>
                        </>
                      )}
                      <dt>Aylık hizmet bedeli</dt>
                      <dd>{formatEur(x.monthlyCents)}</dd>
                      {x.logisticsYearCents > 0 && (
                        <>
                          <dt>Yıllık taşıma ve gümrük</dt>
                          <dd>{formatEur(x.logisticsYearCents)}</dd>
                        </>
                      )}
                      <dt>
                        <b>İlk yıl toplam (tahmini, KDV hariç)</b>
                      </dt>
                      <dd>
                        <b>
                          {formatEur(x.firstYear.minCents)}
                          {x.firstYear.maxCents !== x.firstYear.minCents &&
                            ` – ${formatEur(x.firstYear.maxCents)}`}
                        </b>
                      </dd>
                    </dl>
                    {x.capitalNote && (
                      <p className="muted" style={{ fontSize: 13 }}>
                        Sermaye: {x.capitalNote}
                      </p>
                    )}
                    {x.missing.length > 0 && (
                      <p className="muted" style={{ fontSize: 12 }}>
                        Toplama dahil değil: {x.missing.join(", ")}
                      </p>
                    )}
                    <ul style={{ paddingLeft: 18, fontSize: 14 }}>
                      {SCENARIO_NOTES[x.code].pros.map((t) => (
                        <li key={t}>✓ {t}</li>
                      ))}
                      {SCENARIO_NOTES[x.code].cons.map((t) => (
                        <li key={t} className="muted">
                          – {t}
                        </li>
                      ))}
                    </ul>
                    <ScenarioRequest token={token} scenario={x.code} />
                  </div>
                ))}
              </div>
            </section>
            <section>
              <h2>{n()}. Taşıma (Türkiye → Almanya deposu)</h2>
              {(() => {
                const f = freightOf(c.offer!);
                return (
                  <dl className="kv">
                    <dt>Plan</dt>
                    <dd>
                      Yılda {c.offer!.shipmentsPerYear} sevkiyat × {c.offer!.palletsPerShipment}{" "}
                      palet
                    </dd>
                    <dt>Nakliye (palet başı)</dt>
                    <dd>
                      {f.perPalletCents === null
                        ? "Nakliyeci teklifiyle belirlenecek"
                        : formatEur(f.perPalletCents)}
                    </dd>
                    <dt>Gümrük müşaviri (sevkiyat başı)</dt>
                    <dd>
                      {f.brokerPerShipmentCents === null
                        ? "Teklifle belirlenecek"
                        : formatEur(f.brokerPerShipmentCents)}
                    </dd>
                    {c.offer!.transitNote && (
                      <>
                        <dt>Tahmini süre</dt>
                        <dd>{c.offer!.transitNote}</dd>
                      </>
                    )}
                  </dl>
                );
              })()}
            </section>
            <section>
              <h2>{n()}. Pazaryeri uygunluğu</h2>
              {v.offer.marketplaces[0]!.requirements.length > 0 && (
                <p>
                  Satışa açılmadan önce pazaryerlerinin isteyeceği bilgiler:{" "}
                  <b>{v.offer.marketplaces[0]!.requirements.join(" · ")}</b>
                </p>
              )}
              {v.offer.marketplaces.some((m) => m.unit) ? (
                <table className="tbl" style={{ fontSize: 14 }}>
                  <thead>
                    <tr>
                      <th>Kanal (birim başına)</th>
                      <th>Net satış</th>
                      <th>Komisyon</th>
                      <th>Depo</th>
                      <th>Kargo</th>
                      <th>Kâr</th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.offer.marketplaces.map(
                      (m) =>
                        m.unit && (
                          <tr key={m.code}>
                            <td>
                              {m.name} <span className="muted">(%{m.feePct})</span>
                            </td>
                            <td>{formatEur(m.unit.netCents, { decimals: true })}</td>
                            <td>{formatEur(m.unit.feeCents, { decimals: true })}</td>
                            <td>{formatEur(m.unit.fulfillmentCents, { decimals: true })}</td>
                            <td>{formatEur(m.unit.shippingCents, { decimals: true })}</td>
                            <td>
                              <b>{formatEur(m.unit.profitCents, { decimals: true })}</b>{" "}
                              <span className="muted">(%{m.unit.marginPct})</span>
                            </td>
                          </tr>
                        ),
                    )}
                  </tbody>
                </table>
              ) : (
                <p className="muted">
                  Satış fiyatı ve birim maliyetinizi paylaşırsanız kanal bazında birim kâr hesabını
                  ekleriz.
                </p>
              )}
              <p className="muted" style={{ fontSize: 12 }}>
                Komisyonlar kategoriye göre değişen yaklaşık oranlardır; ödeme ücretleri ve reklam
                dahil değildir. Birim maliyet ürünün depoya gelmiş maliyetidir.
              </p>
            </section>
            <section>
              <h2>{n()}. Yol haritası</h2>
              <ol style={{ paddingLeft: 18 }}>
                {v.offer.timeline.map((t, i) => (
                  <li key={i}>
                    <b>{t.weeks}:</b> {t.title}
                  </li>
                ))}
              </ol>
              <p className="muted" style={{ fontSize: 12 }}>
                Süreler tahminidir; noter randevusu ve resmî kurumların işlem süresine bağlıdır.
              </p>
            </section>
          </>
        )}
        <div className="row" style={{ gap: 12, marginTop: 18 }}>
          <Link className="btn" href="/gorusme-planla">
            Ücretsiz görüşme planla
          </Link>
          <Link href="/fiyatlar">Fiyatları incele</Link>
        </div>
        {allSources.length > 0 && (
          <section>
            <h2>Kaynaklar</h2>
            <ul style={{ paddingLeft: 18, fontSize: 13 }}>
              {allSources.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noreferrer noopener">
                    {s.title}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="muted" style={{ fontSize: 12, marginTop: 24 }}>
          {REPORT_DISCLAIMER}
        </p>
      </div>
    </main>
  );
}
