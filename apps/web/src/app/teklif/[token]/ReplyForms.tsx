"use client";
import { useActionState } from "react";
import { QUOTE_REJECT_REASONS } from "@avrupadasat/core/contract";
import { Submit } from "@/components/Submit";
import { askQuestionAction, rejectQuoteAction } from "./actions";

export function QuestionForm({ token }: { token: string }) {
  const [state, action] = useActionState(askQuestionAction, undefined);
  return (
    <details className="card" style={{ marginTop: 16 }}>
      <summary>Teklifle ilgili bir sorum var</summary>
      {state?.ok ? (
        <p className="alert-ok" role="status">
          Sorunuzu aldık; en kısa sürede e-postayla yanıtlayacağız.
        </p>
      ) : (
        <form action={action} className="form">
          <input type="hidden" name="token" value={token} />
          {state?.error && <p className="alert-err">{state.error}</p>}
          <div className="field">
            <label htmlFor="q-body">Sorunuz</label>
            <textarea id="q-body" name="body" rows={4} minLength={5} maxLength={2000} required />
          </div>
          <Submit pendingText="Gönderiliyor…">Soruyu gönder</Submit>
        </form>
      )}
    </details>
  );
}

export function RejectForm({ token }: { token: string }) {
  const [state, action] = useActionState(rejectQuoteAction, undefined);
  return (
    <details className="card" style={{ marginTop: 16 }}>
      <summary>Teklifi kabul etmiyorum</summary>
      {state?.ok ? (
        <p className="alert-info" role="status">
          Geri bildiriminiz için teşekkürler. Teklif kapatıldı; ihtiyacınız değişirse bize her zaman
          yazabilirsiniz.
        </p>
      ) : (
        <form action={action} className="form">
          <input type="hidden" name="token" value={token} />
          {state?.error && <p className="alert-err">{state.error}</p>}
          <div className="field">
            <label htmlFor="r-reason">Neden</label>
            <select id="r-reason" name="reason" required defaultValue="">
              <option value="" disabled>
                Seçin
              </option>
              {Object.entries(QUOTE_REJECT_REASONS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="r-note">Açıklama (isteğe bağlı)</label>
            <textarea id="r-note" name="note" rows={3} maxLength={1000} />
          </div>
          <Submit pendingText="Gönderiliyor…">Teklifi reddet</Submit>
        </form>
      )}
    </details>
  );
}
