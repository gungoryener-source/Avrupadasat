"use client";
import { useState } from "react";
import { track } from "@/components/consent";
import {
  A2M_HOME,
  TARIC_HOME,
  a2mUrl,
  customsUnionHint,
  parseTariffCode,
  taricUrl,
  type TariffParse,
} from "@/content/tariff";

/**
 * Tarife numarasıyla Türkiye → Almanya ithalat sorgusu: AB'nin resmî kaynaklarına
 * (Access2Markets ve TARIC) hazır parametreli bağlantı verir. Veri sitemizde saklanmaz.
 */
export function TariffLookup() {
  const [value, setValue] = useState("");
  const [result, setResult] = useState<TariffParse | null>(null);
  const ok = result?.ok ? result : null;
  const hint = ok ? customsUnionHint(ok.chapter) : null;
  return (
    <div className="g2">
      <form
        className="card form"
        onSubmit={(e) => {
          e.preventDefault();
          const r = parseTariffCode(value);
          setResult(r);
          if (r.ok) track("tariff_lookup", { chapter: r.chapter });
        }}
        noValidate
      >
        <div className="field">
          <label htmlFor="tariff-code">Tarife numarası (GTİP / HS kodu)</label>
          <input
            id="tariff-code"
            inputMode="numeric"
            autoComplete="off"
            placeholder="ör. 6302 10 00"
            value={value}
            maxLength={20}
            onChange={(e) => {
              setValue(e.target.value);
              setResult(null);
            }}
            aria-invalid={result !== null && !result.ok}
            aria-describedby="tariff-help"
          />
          <small id="tariff-help" className="muted">
            Türkiye&apos;deki ihracat beyannamenizdeki GTİP&apos;in ilk 6–10 hanesi. Bilmiyorsanız{" "}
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
        {result && !result.ok && (
          <p className="alert-err" role="alert">
            {result.error}
          </p>
        )}
        <button className="btn" type="submit">
          Resmî kaynaklarda sorgula
        </button>
      </form>
      <div className="card" aria-live="polite">
        {!ok ? (
          <p className="muted">
            Tarife numarasını girin; ürününüz için Türkiye&apos;den Almanya&apos;ya ithalatta
            geçerli gümrük vergisini, belge ve prosedürleri ve ürün şartlarını gösteren resmî AB
            sorgularını hazırlayalım.
          </p>
        ) : (
          <>
            <h2 style={{ marginTop: 0, fontSize: 20 }}>
              <span className="mono">{ok.digits}</span> için resmî sorgular
            </h2>
            <ul className="checklist">
              <li>
                <b>
                  <a href={a2mUrl(ok.hs6)} target="_blank" rel="noopener noreferrer">
                    Access2Markets: vergi, prosedür ve ürün şartları ↗
                  </a>
                </b>
                <div className="muted" style={{ fontSize: 13 }}>
                  Avrupa Komisyonu · HS {ok.hs6} · Türkiye → Almanya. Gümrük vergisi, ithalat
                  KDV&apos;si, gerekli belgeler, ürün şartları (CE, güvenlik, etiket) ve menşe
                  kuralları.
                </div>
              </li>
              <li>
                <b>
                  <a href={taricUrl(ok.taric10)} target="_blank" rel="noopener noreferrer">
                    TARIC: bugün geçerli gümrük önlemleri ↗
                  </a>
                </b>
                <div className="muted" style={{ fontSize: 13 }}>
                  AB gümrük tarifesi veritabanı · {ok.taric10} · menşe Türkiye. Vergi oranı,
                  kotalar, anti-damping ve istenen belge kodları.
                </div>
              </li>
            </ul>
            {hint && (
              <p className={hint.kind === "atr" ? "note" : "note warn"}>
                <b>Gümrük Birliği:</b> {hint.text}
              </p>
            )}
            <p className="note">
              Gümrük vergisi sıfır olsa da Almanya&apos;da ithalat KDV&apos;si (Einfuhrumsatzsteuer)
              ödenir. Bu sorgular ön bilgidir; kesin sınıflandırma gümrük müşaviri veya bağlayıcı
              tarife bilgisi (vZTA) ile yapılır.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
