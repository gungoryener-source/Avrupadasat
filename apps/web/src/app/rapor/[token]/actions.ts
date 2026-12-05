"use server";
import { requestScenarioQuote } from "@/server/eligibility";
import { hit } from "@/server/rate-limit";
import { clientIp } from "@/server/session";

export type ScenarioRequestState = { ok?: boolean; error?: string } | undefined;

/** Müşteri: rapordaki bir senaryo için teklif ister (IP başına hız sınırlı) */
export async function requestScenarioQuoteAction(
  _: ScenarioRequestState,
  fd: FormData,
): Promise<ScenarioRequestState> {
  const ip = await clientIp();
  if (!(await hit(`report-quote:${ip ?? "?"}`, 5, 3600)))
    return { error: "Çok fazla istek. Lütfen daha sonra tekrar deneyin." };
  const token = String(fd.get("token") ?? "").slice(0, 100);
  const scenario = String(fd.get("scenario") ?? "");
  const r = await requestScenarioQuote(token, scenario, ip ?? null);
  return r.ok ? { ok: true } : { error: r.error };
}
