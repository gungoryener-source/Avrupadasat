"use client";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { track } from "@/components/consent";
import { A2M_HOME, TARIC_HOME, a2mUrl, taricUrl } from "@/content/tariff";
import type { TaricLookup, TaricMeasure, TaricResult } from "@/server/taric";

const GROUP_TITLE: Record<TaricMeasure["group"], string> = {
  duty: "Gümrük vergileri ve tercihler",
  defence: "Anti-damping ve ek vergiler",
  other: "Diğer ücret ve birimler",
  control: "İthalat kontrolleri ve belge şartları",
};

const fmtDate = (iso: string | null) =>
  iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("tr-TR", { timeZone: "UTC" }) : "";

/**
 * Tarife numarasıyla Türkiye → Almanya ithalat sorgusu. Sonuçlar sitemizdeki TARIC verisinden
 * (Avrupa Komisyonu, aylık) gelir; tam ayrıntı için resmî sayfalara bağlantı verilir.
 */
/** ?gtip= ile gelen kodu önceden doldurur (ürün kartından "Ayrıntılı sorgu") */
export function TariffLookupFromQuery() {
  const code = (useSearchParams().get("gtip") ?? "").replace(/[^\d ]/g, "").slice(0, 20);
  return <TariffLookup key={code} initialCode={code} />;
}

export function TariffLookup({ initialCode = "" }: { initialCode?: string }) {
  const [value, setValue] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<TaricLookup | null>(null);

  async function run(code: string) {
    setBusy(true);
    try {
      const r = await fetch(`/api/tarife?kod=${encodeURIComponent(code)}`);
      const body = (await r.json()) as TaricLookup;
      setData(body);
      if (body.ok) track("tariff_lookup", { chapter: body.result.code.slice(0, 2) });
    } catch {
      setData({ ok: false, error: "Bağlantı hatası. Tekrar deneyin." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="tl-wrap">
      <form
        className="card form tl-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) void run(value);
        }}
      >
        <div className="field">
          <label htmlFor="tariff-code">Tarife numarası (GTİP / HS kodu)</label>
          <div className="tl-row">
            <input
              id="tariff-code"
              inputMode="numeric"
              autoComplete="off"
              placeholder="ör. 6302 10 00"
              value={value}
              maxLength={20}
              onChange={(e) => setValue(e.target.value)}
              aria-describedby="tariff-help"
            />
            <button className="btn" type="submit" disabled={busy || !value.trim()}>
              {busy ? "Sorgulanıyor…" : "Sorgula"}
            </button>
          </div>
          <small id="tariff-help" className="muted">
            İhracat beyannamenizdeki GTİP&apos;in ilk 4–10 hanesi. Bilmiyorsanız{" "}
            <a href={A2M_HOME} target="_blank" rel="noopener noreferrer">
              Access2Markets
            </a>{" "}
            veya{" "}
            <a href={TARIC_HOME} target="_blank" rel="noopener noreferrer">
              TARIC
            </a>{" "}
            üzerinde ürün adıyla arayabilirsiniz.
          </small>
        </div>
      </form>

      <div aria-live="polite">
        {data && !data.ok && (
          <div className="card">
            <p className="alert-err" role="alert">
              {data.error}
            </p>
            {data.suggestions && data.suggestions.length > 0 && (
              <CodeList
                items={data.suggestions}
                onPick={(c) => {
                  setValue(c);
                  void run(c);
                }}
              />
            )}
          </div>
        )}
        {data?.ok && (
          <Result
            r={data.result}
            onPick={(c) => {
              setValue(c);
              void run(c);
            }}
          />
        )}
      </div>
    </div>
  );
}

function CodeList({
  items,
  onPick,
}: {
  items: { code: string; description: string }[];
  onPick: (code: string) => void;
}) {
  return (
    <ul className="tl-codes">
      {items.map((c) => (
        <li key={c.code}>
          <button type="button" onClick={() => onPick(c.code)}>
            <span className="mono">{spaced(c.code)}</span> {c.description}
          </button>
        </li>
      ))}
    </ul>
  );
}

const spaced = (c: string) => `${c.slice(0, 4)} ${c.slice(4, 6)} ${c.slice(6, 8)} ${c.slice(8)}`;

function Result({ r, onPick }: { r: TaricResult; onPick: (code: string) => void }) {
  const groups = (["duty", "defence", "other", "control"] as const)
    .map((g) => [g, r.measures.filter((m) => m.group === g)] as const)
    .filter(([, list]) => list.length > 0);
  const atrNote =
    r.headline?.type === "106"
      ? "Sanayi ürünü: AB–Türkiye Gümrük Birliği kapsamında. Malla birlikte A.TR dolaşım belgesi sunulur."
      : r.headline?.type === "142"
        ? "Bu ürün Gümrük Birliği dışında; Türkiye için tercihli tarife var. Tercihten yararlanmak için menşe ispatı (genellikle EUR.1) gerekir."
        : "Bu ürün için Türkiye'ye özel bir indirim görünmüyor; genel oran uygulanır. Kotalar ve diğer önlemler aşağıda.";
  return (
    <div className="card tl-result">
      <p className="tl-path muted">
        {r.path.map((p) => (
          <span key={p.code}>
            <span className="mono">{p.code.slice(0, 4)}</span> {p.description} ›{" "}
          </span>
        ))}
      </p>
      <h2>
        <span className="mono">{spaced(r.code)}</span> {r.description}
      </h2>

      {!r.declarable && r.children.length > 0 ? (
        <>
          <p className="note warn">
            Bu kod beyan edilebilir son seviye değil. Ürününüze uyan alt kodu seçin:
          </p>
          <CodeList items={r.children} onPick={onPick} />
        </>
      ) : (
        <>
          {r.headline && (
            <div className="tl-head">
              <div>
                <div className="tl-k">Türkiye menşeli için gümrük vergisi</div>
                <div className="tl-v">{r.headline.duty}</div>
                <div className="muted tl-basis">{r.headline.basis}</div>
              </div>
              {r.thirdCountryDuty && r.headline.type !== "103" && (
                <div>
                  <div className="tl-k">AB dışı genel oran</div>
                  <div className="tl-v tl-v2">{r.thirdCountryDuty}</div>
                  <div className="muted tl-basis">Belge sunulmazsa uygulanabilir</div>
                </div>
              )}
            </div>
          )}
          {r.hasDefence && (
            <p className="note warn" role="note">
              <b>Dikkat:</b> Bu üründe anti-damping veya ek vergi önlemi var; yukarıdaki orana ek
              olarak uygulanabilir. Ayrıntılar aşağıda.
            </p>
          )}
          <p className={r.headline?.type === "106" ? "note" : "note warn"}>{atrNote}</p>

          {groups.map(([g, list]) => (
            <section key={g} className="tl-group">
              <h3>{GROUP_TITLE[g]}</h3>
              <ul className="tl-list">
                {list.map((m, i) => (
                  <li
                    key={`${m.type}-${m.origin}-${m.appliesAt}-${m.start}-${m.quota}-${m.additionalCode}-${i}`}
                  >
                    <div className="tl-li-main">
                      <b>{m.typeLabel}</b>
                      {m.duty && <span className="tl-duty">{m.duty}</span>}
                      {m.upcoming && (
                        <span className="tag warn">{fmtDate(m.start)} itibarıyla</span>
                      )}
                    </div>
                    <div className="muted tl-li-sub">
                      {m.originName}
                      {m.quota && <> · kota no {m.quota}</>}
                      {m.additionalCode && <> · ek kod {m.additionalCode} (firmaya/ürüne özel)</>}
                      {m.end && <> · {fmtDate(m.end)} tarihine kadar</>}
                      {m.legal && <> · {m.legal}</>}
                    </div>
                    {m.certificates.length > 0 && (
                      <ul className="tl-certs">
                        {m.certificates.map((c) => (
                          <li key={c.code}>
                            <span className="mono">{c.code}</span> {c.text || "—"}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}

      <p className="note">
        Gümrük vergisi sıfır olsa da Almanya&apos;da ithalat KDV&apos;si (Einfuhrumsatzsteuer)
        ödenir. Bu sonuçlar ön bilgidir; kesin sınıflandırma gümrük müşaviri veya bağlayıcı tarife
        bilgisi (vZTA) ile yapılır.
      </p>
      <p className="tl-links">
        <a href={taricUrl(r.code)} target="_blank" rel="noopener noreferrer">
          TARIC&apos;te tüm ayrıntılar ↗
        </a>
        <a href={a2mUrl(r.code.slice(0, 6))} target="_blank" rel="noopener noreferrer">
          Access2Markets: ürün şartları ve prosedürler ↗
        </a>
      </p>
      <p className="muted tl-src">
        Kaynak: Avrupa Komisyonu, TARIC ({r.meta.folder} verisi). Yalnız Türkiye menşeli ithalata
        uygulanan önlemler gösterilir.
      </p>
    </div>
  );
}
