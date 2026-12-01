"use client";
import { useActionState } from "react";
import { Submit } from "@/components/Submit";
import { sendReportAction } from "../../../report-actions";

/**
 * Sayfa gönderimden sonra yenilense de bileşen aynı yerde kalır (draft=false) ve tek seferlik
 * bağlantıyı göstermeye devam eder; taslak değilse ve bağlantı yoksa hiçbir şey göstermez.
 */
export function SendReport({ id, leadId, draft }: { id: string; leadId: string; draft: boolean }) {
  const [state, action] = useActionState(sendReportAction, undefined);
  if (!draft && !state?.link) return null;
  return (
    <form action={action} className="form">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="leadId" value={leadId} />
      {state?.error && <p className="alert-err">{state.error}</p>}
      {state?.link ? (
        <p className="alert-info">
          Rapor müşteriye e-postayla gönderildi. Bağlantı yalnız şimdi gösterilir:
          <br />
          <a href={state.link} target="_blank" rel="noreferrer">
            {state.link}
          </a>
        </p>
      ) : (
        <Submit pendingText="Gönderiliyor…">Onayla ve müşteriye gönder</Submit>
      )}
    </form>
  );
}
