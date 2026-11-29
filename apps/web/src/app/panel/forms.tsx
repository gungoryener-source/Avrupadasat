"use client";
import { useRouter } from "next/navigation";
import { useActionState, useRef, useState } from "react";
import { DOC_KIND_GROUPS, DOC_KIND_LABEL } from "@avrupadasat/core/documents";
import { Submit } from "@/components/Submit";
import {
  createAsnAction,
  importCatalogAction,
  inviteMemberAction,
  uploadDocAction,
  type PanelState,
} from "./actions";

function Result({ state }: { state: PanelState }) {
  if (!state) return null;
  return (
    <>
      {state.error && (
        <p className="alert-err" role="alert">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p className="alert-ok" role="status">
          {state.ok}
        </p>
      )}
      {state.errors && state.errors.length > 0 && (
        <ul className="muted" style={{ fontSize: 13 }}>
          {state.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </>
  );
}

export function AsnForm() {
  const [state, action] = useActionState(createAsnAction, undefined);
  return (
    <form action={action} className="card form">
      <h2 style={{ margin: 0, fontSize: 19 }}>Yeni sevkiyat bildir (ASN)</h2>
      <Result state={state} />
      <div className="g2" style={{ gap: 12 }}>
        <div className="field">
          <label htmlFor="reference">Sevkiyat referansı</label>
          <input
            id="reference"
            name="reference"
            required
            maxLength={60}
            placeholder="ör. 2026-KASIM-01"
          />
        </div>
        <div className="field">
          <label htmlFor="expectedAt">Tahmini varış</label>
          <input id="expectedAt" name="expectedAt" type="date" />
        </div>
        <div className="field">
          <label htmlFor="origin">Çıkış yeri</label>
          <input id="origin" name="origin" placeholder="ör. Bursa fabrika" />
        </div>
        <div className="field">
          <label htmlFor="carrier">Taşıyıcı</label>
          <input id="carrier" name="carrier" />
        </div>
        <div className="field">
          <label htmlFor="pallets">Palet</label>
          <input id="pallets" name="pallets" type="number" min={0} defaultValue={1} required />
        </div>
        <div className="field">
          <label htmlFor="cartons">Koli</label>
          <input id="cartons" name="cartons" type="number" min={0} defaultValue={10} required />
        </div>
      </div>
      <div className="field">
        <label htmlFor="lines">Ürünler (her satır: SKU;adet)</label>
        <textarea
          id="lines"
          name="lines"
          rows={5}
          placeholder={"HV-50x90-BEYAZ;240\nHV-70x140-GRI;120"}
        />
      </div>
      <div className="field">
        <label htmlFor="linesFile">veya CSV yükleyin (başlıklar: sku;adet)</label>
        <input id="linesFile" name="linesFile" type="file" accept=".csv,text/csv" />
      </div>
      <Submit>Sevkiyatı bildir</Submit>
    </form>
  );
}

const ACCEPT = ".pdf,.jpg,.jpeg,.png,.xlsx,.docx,.csv";
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_FILES = 20;

type Item = { id: number; file: File; status: "wait" | "up" | "ok" | "err"; msg?: string };

/**
 * Belge yükleme: sürükle-bırak veya seçerek ÇOKLU dosya. Her dosya ayrı yüklenir ve durumu ayrı
 * gösterilir (sırada / yükleniyor / yüklendi / hata). Tür ve boyut sunucuda yeniden denetlenir;
 * dosya virüs taraması bitene kadar karantinada kalır.
 */
export function UploadForm({
  shipmentId,
  defaultKind = "TICARI_FATURA",
}: {
  shipmentId?: string;
  defaultKind?: string;
}) {
  const router = useRouter();
  const [kind, setKind] = useState(defaultKind);
  const [expiresAt, setExpiresAt] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  const add = (list: FileList | null) => {
    if (!list) return;
    const next = [...list].slice(0, MAX_FILES).map<Item>((file) => {
      const ext = file.name.toLowerCase().split(".").pop() ?? "";
      const bad = !ACCEPT.split(",").includes(`.${ext}`)
        ? "Desteklenmeyen dosya türü"
        : file.size > MAX_BYTES
          ? "10 MB'tan büyük"
          : file.size === 0
            ? "Boş dosya"
            : undefined;
      return { id: ++seq.current, file, status: bad ? "err" : "wait", msg: bad };
    });
    setItems((cur) => [...cur.filter((x) => x.status !== "ok"), ...next].slice(-MAX_FILES));
  };

  const upload = async () => {
    const queue = items.filter((x) => x.status === "wait");
    if (!queue.length) return;
    setBusy(true);
    for (const [i, it] of queue.entries()) {
      setItems((cur) => cur.map((x) => (x.id === it.id ? { ...x, status: "up" } : x)));
      const fd = new FormData();
      fd.set("file", it.file);
      fd.set("kind", kind);
      if (shipmentId) fd.set("shipmentId", shipmentId);
      if (expiresAt) fd.set("expiresAt", expiresAt);
      fd.set("batchCount", String(queue.length));
      fd.set("batchLast", i === queue.length - 1 ? "1" : "0");
      let r: PanelState;
      try {
        r = await uploadDocAction(undefined, fd);
      } catch {
        r = { error: "Bağlantı hatası" };
      }
      setItems((cur) =>
        cur.map((x) =>
          x.id === it.id
            ? r?.error
              ? { ...x, status: "err", msg: r.error }
              : { ...x, status: "ok", msg: "Yüklendi · kontrol bekliyor" }
            : x,
        ),
      );
    }
    setBusy(false);
    router.refresh();
  };

  const waiting = items.filter((x) => x.status === "wait").length;
  return (
    <div className="form upl">
      <div className="inline-form">
        <div className="field">
          <label htmlFor="kind">Belge türü</label>
          <select id="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            {DOC_KIND_GROUPS.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.kinds.map((k) => (
                  <option key={k} value={k}>
                    {DOC_KIND_LABEL[k]}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        {!shipmentId && (
          <div className="field">
            <label htmlFor="expiresAt">Son geçerlilik (isteğe bağlı)</label>
            <input
              id="expiresAt"
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </div>
        )}
      </div>
      <div
        className={`upl-drop${drag ? " is-drag" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          add(e.dataTransfer.files);
        }}
      >
        <p style={{ margin: 0 }}>
          <b>Dosyaları buraya sürükleyin</b> veya{" "}
          <button type="button" className="linklike" onClick={() => input.current?.click()}>
            bilgisayardan seçin
          </button>
        </p>
        <small className="muted">
          PDF, JPG, PNG, XLSX, DOCX, CSV · dosya başına en fazla 10 MB · tek seferde {MAX_FILES}{" "}
          dosya
        </small>
        <input
          ref={input}
          id="file"
          type="file"
          multiple
          accept={ACCEPT}
          aria-label="Dosya seçin"
          className="sr-only"
          onChange={(e) => {
            add(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {items.length > 0 && (
        <ul className="upl-list" aria-live="polite">
          {items.map((x) => (
            <li key={x.id} className={`upl-${x.status}`}>
              <span className="upl-name">{x.file.name}</span>
              <span className="upl-st">
                {x.status === "wait" ? "Sırada" : x.status === "up" ? "Yükleniyor…" : (x.msg ?? "")}
              </span>
              {x.status !== "up" && x.status !== "ok" && !busy && (
                <button
                  type="button"
                  className="linklike"
                  aria-label={`${x.file.name} listeden çıkar`}
                  onClick={() => setItems((cur) => cur.filter((y) => y.id !== x.id))}
                >
                  Çıkar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div>
        <button type="button" className="btn" disabled={busy || waiting === 0} onClick={upload}>
          {busy ? "Yükleniyor…" : waiting > 1 ? `${waiting} dosyayı yükle` : "Yükle"}
        </button>
      </div>
    </div>
  );
}

export function CatalogForm() {
  const [state, action] = useActionState(importCatalogAction, undefined);
  return (
    <form action={action} className="card form">
      <h2 style={{ margin: 0, fontSize: 19 }}>Ürün kartlarını içe aktar</h2>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>
        CSV başlıkları: <span className="mono">sku;ad;ean</span>. Stok miktarı depoda sayımla
        girilir.
      </p>
      <Result state={state} />
      <div className="field">
        <label htmlFor="cat-file">CSV dosyası</label>
        <input id="cat-file" name="file" type="file" accept=".csv,text/csv" />
      </div>
      <div className="field">
        <label htmlFor="cat-csv">veya yapıştırın</label>
        <textarea
          id="cat-csv"
          name="csv"
          rows={4}
          placeholder={"sku;ad;ean\nHV-50x90-BEYAZ;Havlu 50x90 beyaz;8690000000011"}
        />
      </div>
      <Submit>İçe aktar</Submit>
    </form>
  );
}

export function InviteForm() {
  const [state, action] = useActionState(inviteMemberAction, undefined);
  return (
    <form action={action} className="card form">
      <h2 style={{ margin: 0, fontSize: 19 }}>Ekip üyesi davet et</h2>
      <Result state={state} />
      <div className="inline-form">
        <div className="field">
          <label htmlFor="inv-name">Ad soyad</label>
          <input id="inv-name" name="name" required />
        </div>
        <div className="field">
          <label htmlFor="inv-email">E-posta</label>
          <input id="inv-email" name="email" type="email" required />
        </div>
        <Submit>Davet et</Submit>
      </div>
    </form>
  );
}
