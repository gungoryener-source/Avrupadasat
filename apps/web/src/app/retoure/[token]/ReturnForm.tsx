"use client";
import { startTransition, useActionState, useState } from "react";
import {
  PHOTO_SUGGESTED,
  RETURN_REASON_DE,
  RETURN_REASONS,
  type ReturnReasonCode,
} from "@avrupadasat/core/returns";
import { createAction } from "../actions";

type Line = { sku: string; name: string; ordered: number; returnable: number };

/**
 * Fotoğrafı tarayıcıda küçültür (uzun kenar 1600 px, JPEG %80). Telefon fotoğrafları birkaç MB
 * olur; sunucu istek sınırına (Vercel ~4,5 MB) takılmadan 3 fotoğraf gönderilebilsin.
 * Küçültülemezse (eski tarayıcı) dosya olduğu gibi gider; sunucu boyutu yine denetler.
 */
async function shrink(f: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(f);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.8));
    return blob
      ? new File([blob], f.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" })
      : f;
  } catch {
    return f;
  }
}

export function ReturnForm({
  token,
  lines,
  maxPhotos,
}: {
  token: string;
  lines: Line[];
  maxPhotos: number;
}) {
  const [state, action, pending] = useActionState(createAction, undefined);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState<Record<string, string>>({});
  const chosen = lines.filter((l) => (qty[l.sku] ?? 0) > 0);
  const photoHint = chosen.some((l) => PHOTO_SUGGESTED.includes(reason[l.sku] as ReturnReasonCode));
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const files = fd.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
        fd.delete("photos");
        for (const f of await Promise.all(files.slice(0, maxPhotos + 1).map(shrink)))
          fd.append("photos", f);
        startTransition(() => action(fd));
      }}
    >
      <input type="hidden" name="token" value={token} />
      <table className="tbl tbl-stack">
        <thead>
          <tr>
            <th>Artikel</th>
            <th>Menge</th>
            <th>Grund</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.sku}>
              <td>
                <input type="hidden" name="sku" value={l.sku} />
                <b>{l.name}</b>
                <div className="muted" style={{ fontSize: 12 }}>
                  Art.-Nr. {l.sku} · bestellt {l.ordered}
                </div>
              </td>
              <td data-l="Menge">
                {l.returnable === 0 ? (
                  <span className="muted">bereits angemeldet</span>
                ) : (
                  <select
                    name={`q:${l.sku}`}
                    aria-label={`${l.name} Menge`}
                    value={qty[l.sku] ?? 0}
                    onChange={(e) => setQty((q) => ({ ...q, [l.sku]: Number(e.target.value) }))}
                  >
                    {Array.from({ length: l.returnable + 1 }, (_, i) => (
                      <option key={i} value={i}>
                        {i}
                      </option>
                    ))}
                  </select>
                )}
              </td>
              <td data-l="Grund">
                {(qty[l.sku] ?? 0) > 0 && (
                  <select
                    name={`r:${l.sku}`}
                    aria-label={`${l.name} Rückgabegrund`}
                    required
                    value={reason[l.sku] ?? ""}
                    onChange={(e) => setReason((r) => ({ ...r, [l.sku]: e.target.value }))}
                  >
                    <option value="">Bitte wählen</option>
                    {RETURN_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {RETURN_REASON_DE[r]}
                      </option>
                    ))}
                  </select>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="field">
        <label htmlFor="rt-photos">Fotos (optional, höchstens {maxPhotos}; JPG, PNG, WebP)</label>
        <input
          id="rt-photos"
          name="photos"
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
        />
        {photoHint && (
          <small className="muted">
            Bei Defekt, Transportschaden oder falschem Artikel helfen uns Fotos, die Rücksendung
            schneller zu bearbeiten.
          </small>
        )}
      </div>
      <div className="field">
        <label htmlFor="rt-comment">Anmerkung (optional)</label>
        <textarea id="rt-comment" name="comment" maxLength={1000} rows={3} />
      </div>
      <div className="field">
        <label htmlFor="rt-email">E-Mail für Rückfragen (optional)</label>
        <input id="rt-email" name="email" type="email" maxLength={200} autoComplete="email" />
      </div>
      {state?.error && (
        <p className="alert-err" role="alert">
          {state.error}
        </p>
      )}
      <button className="btn btn-p" disabled={pending || chosen.length === 0}>
        {pending ? "Wird gesendet …" : "Rücksendung anmelden"}
      </button>
    </form>
  );
}
