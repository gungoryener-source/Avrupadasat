"use client";
import { useActionState } from "react";
import { Submit } from "@/components/Submit";
import { sendReportAction } from "../../../report-actions";

export function SendReport({ id, leadId }: { id: string; leadId: string }) {
  const [state, action] = useActionState(sendReportAction, undefined);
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
