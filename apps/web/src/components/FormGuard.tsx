"use client";
import Script from "next/script";
import { useEffect, useRef } from "react";

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

/** Bal küpü alanının adı: sunucu tarafı `guardForm` aynı adı okur */
export const HONEYPOT_FIELD = "website";

type TurnstileApi = { reset: (el?: HTMLElement) => void };

/**
 * Herkese açık formlar için koruma: görünmez bal küpü alanı + (anahtar varsa) Cloudflare Turnstile.
 * `resetKey` değişince (ör. hatalı girişten sonra) Turnstile yeniden üretilir; jeton tek kullanımlıktır.
 */
export function FormGuard({ resetKey }: { resetKey?: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!SITE_KEY || resetKey === undefined || !box.current) return;
    (window as unknown as { turnstile?: TurnstileApi }).turnstile?.reset(box.current);
  }, [resetKey]);
  return (
    <>
      <div aria-hidden style={{ position: "absolute", left: "-9999px" }}>
        <label>
          Web sitesi <input name={HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      {SITE_KEY && (
        <>
          <Script
            src="https://challenges.cloudflare.com/turnstile/v0/api.js"
            strategy="afterInteractive"
          />
          <div ref={box} className="cf-turnstile" data-sitekey={SITE_KEY} data-language="tr" />
        </>
      )}
    </>
  );
}
