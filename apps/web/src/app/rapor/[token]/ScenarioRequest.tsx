"use client";
import { useActionState } from "react";
import { requestScenarioQuoteAction, type ScenarioRequestState } from "./actions";

/** Senaryo kartındaki "Bu senaryo için teklif iste" düğmesi */
export function ScenarioRequest({ token, scenario }: { token: string; scenario: string }) {
  const [state, action, pending] = useActionState<ScenarioRequestState, FormData>(
    requestScenarioQuoteAction,
    undefined,
  );
  if (state?.ok)
    return (
      <p className="alert-info" role="status" style={{ margin: 0 }}>
        Talebiniz alındı. Ekibimiz teklifinizi hazırlayıp e-postayla gönderecek.
      </p>
    );
  return (
    <form action={action}>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="scenario" value={scenario} />
      <button type="submit" className="btn" disabled={pending}>
        {pending ? "Gönderiliyor…" : "Bu senaryo için teklif iste"}
      </button>
      {state?.error && (
        <p className="alert-err" role="alert" style={{ marginTop: 6 }}>
          {state.error}
        </p>
      )}
    </form>
  );
}
