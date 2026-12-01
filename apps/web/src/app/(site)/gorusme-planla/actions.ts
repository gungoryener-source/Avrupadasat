"use server";
import { after } from "next/server";
import { requestAppointment } from "@/server/appointments";
import { CHALLENGE_FAILED_MESSAGE, guardForm } from "@/server/form-guard";
import { sendCapiEvent } from "@/server/meta-capi";
import { clientIp, userAgent } from "@/server/session";

export type AppointmentState =
  | { ok: true; ics: string; when: string }
  | { ok: false; error?: string; fieldErrors?: Record<string, string> }
  | undefined;

const ATTR = [
  "utmSource",
  "utmMedium",
  "utmCampaign",
  "gclid",
  "fbclid",
  "landingPath",
  "landingVariant",
] as const;

export async function requestAppointmentAction(
  _: AppointmentState,
  fd: FormData,
): Promise<AppointmentState> {
  const ip = await clientIp();
  const guard = await guardForm(fd, ip);
  if (guard === "bot") return { ok: false, error: "Gönderilemedi." };
  if (guard === "challenge_failed") return { ok: false, error: CHALLENGE_FAILED_MESSAGE };
  const attribution: Record<string, string> = {};
  for (const k of ATTR) {
    const v = fd.get(k);
    if (typeof v === "string" && v) attribution[k] = v.slice(0, 200);
  }
  const str = (k: string) => String(fd.get(k) ?? "");
  const r = await requestAppointment(
    {
      name: str("name"),
      company: str("company"),
      email: str("email"),
      phone: str("phone"),
      preferredOn: str("preferredOn"),
      slot: str("slot"),
      topic: str("topic") || undefined,
      consentKvkk: fd.get("consentKvkk") === "on",
    },
    attribution,
    ip,
  );
  if (!r.ok)
    return r.reason === "rate_limited"
      ? { ok: false, error: "Kısa sürede çok fazla talep gönderildi. Daha sonra tekrar deneyin." }
      : { ok: false, fieldErrors: r.fieldErrors };
  // Meta CAPI "Schedule": yalnız tarayıcıda reklam onayı verilmişse, aynı event_id ile
  const eventId = str("eventId");
  if (fd.get("adsConsent") === "1" && /^[0-9a-f-]{36}$/.test(eventId)) {
    const ua = await userAgent();
    const e = {
      eventId,
      eventName: "Schedule" as const,
      email: str("email"),
      phone: str("phone"),
      sourceUrl: str("sourceUrl").slice(0, 300),
      ip,
      userAgent: ua,
    };
    after(() => sendCapiEvent(e).then(() => undefined));
  }
  return { ok: true, ics: r.ics, when: `${str("preferredOn")} ${str("slot")}` };
}
