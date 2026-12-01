"use client";
import Script from "next/script";
import { useActionState, useMemo, useState } from "react";
import { APPOINTMENT_SLOTS } from "@avrupadasat/core/appointment";
import {
  requestAppointmentAction,
  type AppointmentState,
} from "@/app/(site)/gorusme-planla/actions";
import { TURNSTILE_KEY, useAttribution, useFormTracking } from "@/components/LeadForm";
import { Submit } from "@/components/Submit";

/** Berlin saatini Türkiye saatine çevirir (kış: +2, yaz: +1) — yalnız gösterim */
function trTime(date: string, slot: string): string {
  if (!date) return "";
  const [h, m] = slot.split(":").map(Number) as [number, number];
  const probe = new Date(`${date}T12:00:00Z`);
  const berlinNoon = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Berlin",
      hour: "numeric",
      hourCycle: "h23",
    }).format(probe),
  );
  const diff = 15 - berlinNoon; // İstanbul UTC+3 → öğlen 15:00
  return `${String(h + diff).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function AppointmentForm() {
  const [state, action] = useActionState<AppointmentState, FormData>(
    requestAppointmentAction,
    undefined,
  );
  const attr = useAttribution();
  const track = useFormTracking(state, "schedule", "gorusme");
  const [f, setF] = useState({
    name: "",
    company: "",
    email: "",
    phone: "",
    preferredOn: "",
    slot: "10:00",
    topic: "",
  });
  const set =
    (k: keyof typeof f) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setF((p) => ({ ...p, [k]: e.target.value }));
  const icsHref = useMemo(
    () => (state?.ok ? `data:text/calendar;charset=utf-8,${encodeURIComponent(state.ics)}` : null),
    [state],
  );
  const fe = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  if (state?.ok)
    return (
      <div className="alert-ok" role="status" style={{ padding: 20 }}>
        <b>Görüşme talebiniz alındı.</b> Saati bir iş günü içinde e-postayla onaylayacağız.
        <br />
        <a href={icsHref!} download="avrupadasat-gorusme.ics">
          Takvime ekle (.ics)
        </a>
      </div>
    );
  const field = (k: keyof typeof f, label: string, type = "text", auto?: string) => (
    <div className="field">
      <label htmlFor={`gp-${k}`}>{label}</label>
      <input
        id={`gp-${k}`}
        name={k}
        type={type}
        autoComplete={auto}
        required
        value={f[k]}
        onChange={set(k)}
        aria-invalid={!!fe[k]}
      />
      {fe[k] && <span className="err">{fe[k]}</span>}
    </div>
  );
  return (
    <form action={action} className="form" noValidate onSubmitCapture={track}>
      <input type="hidden" name="eventId" defaultValue="" />
      <input type="hidden" name="adsConsent" defaultValue="0" />
      <input type="hidden" name="sourceUrl" defaultValue="" />
      {Object.entries(attr).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <div aria-hidden style={{ position: "absolute", left: "-9999px" }}>
        <label>
          Web sitesi <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      {state && !state.ok && state.error && <p className="alert-err">{state.error}</p>}
      <div className="g2">
        {field("name", "Ad soyad", "text", "name")}
        {field("company", "Firma", "text", "organization")}
        {field("email", "E-posta", "email", "email")}
        {field("phone", "Telefon", "tel", "tel")}
      </div>
      <div className="g2">
        <div className="field">
          <label htmlFor="gp-preferredOn">Tercih ettiğiniz gün (hafta içi)</label>
          <input
            id="gp-preferredOn"
            name="preferredOn"
            type="date"
            required
            value={f.preferredOn}
            onChange={set("preferredOn")}
            aria-invalid={!!fe.preferredOn}
          />
          {fe.preferredOn && <span className="err">{fe.preferredOn}</span>}
        </div>
        <div className="field">
          <label htmlFor="gp-slot">Saat (Almanya saati)</label>
          <select id="gp-slot" name="slot" value={f.slot} onChange={set("slot")}>
            {APPOINTMENT_SLOTS.map((s) => (
              <option key={s} value={s}>
                {s}
                {f.preferredOn ? ` (Türkiye ${trTime(f.preferredOn, s)})` : ""}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="gp-topic">Konuşmak istediğiniz konu (isteğe bağlı)</label>
        <textarea
          id="gp-topic"
          name="topic"
          rows={3}
          maxLength={1000}
          value={f.topic}
          onChange={set("topic")}
        />
      </div>
      <label className="check">
        <input type="checkbox" name="consentKvkk" required />
        <span>
          <a href="/kvkk" target="_blank" rel="noopener">
            KVKK aydınlatma metnini
          </a>{" "}
          okudum; verilerimin görüşme talebimi yanıtlamak için işlenmesini kabul ediyorum.
        </span>
      </label>
      {fe.consentKvkk && <span className="err">{fe.consentKvkk}</span>}
      {TURNSTILE_KEY && (
        <>
          <Script
            src="https://challenges.cloudflare.com/turnstile/v0/api.js"
            strategy="afterInteractive"
          />
          <div className="cf-turnstile" data-sitekey={TURNSTILE_KEY} data-language="tr" />
        </>
      )}
      <Submit pendingText="Gönderiliyor…">Görüşme talep et</Submit>
    </form>
  );
}
