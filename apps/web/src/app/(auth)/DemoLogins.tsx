"use client";

import type { DemoLogin } from "@/server/demo-accounts";

/** Demo giriş bilgileri: tıklayınca giriş formunu doldurur (yalnız demo ortamında gösterilir) */
export function DemoLogins({ password, accounts }: { password: string; accounts: DemoLogin[] }) {
  function fill(email: string) {
    const e = document.getElementById("email") as HTMLInputElement | null;
    const p = document.getElementById("password") as HTMLInputElement | null;
    if (!e || !p) return;
    e.value = email;
    p.value = password;
    e.closest("form")?.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus();
  }
  return (
    <section className="demo-logins" aria-labelledby="demo-logins-h">
      <h2 id="demo-logins-h">Demo hesapları</h2>
      <p className="muted">
        Bu bir deneme sitesidir; veriler örnektir. Şifre tüm hesaplar için aynı.
      </p>
      <ul>
        {accounts.map((a) => (
          <li key={a.email}>
            <div>
              <b>{a.label}</b>
              <div className="muted demo-desc">{a.desc}</div>
              <div className="demo-cred">
                <span className="mono">{a.email}</span>
                <span className="mono">{password}</span>
              </div>
            </div>
            <button type="button" className="btn btn-o btn-sm" onClick={() => fill(a.email)}>
              Bu hesapla doldur
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
