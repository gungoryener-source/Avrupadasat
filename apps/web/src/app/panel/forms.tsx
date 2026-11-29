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

type AsnRow = { key: number; sku: string; qty: string; lot: string; skt: string };
const emptyRow = (key: number): AsnRow => ({ key, sku: "", qty: "", lot: "", skt: "" });

/**
 * Sevkiyat bildirimi (ASN): ürünler katalogdan seçilir, adet girilir (CSV yükleme de var).
 * Tablo gizli "lines" alanına "SKU;adet;parti;SKT" olarak yazılır; sunucu aynı ayrıştırıcıyı kullanır.
 * Gıda/kozmetik gibi ürünlerde parti no ve SKT zorunludur (mal kabulde depo da girebilir).
 */
export function AsnForm({
  products,
}: {
  products: { sku: string; name: string; lotRequired: boolean }[];
}) {
  const [state, action] = useActionState(createAsnAction, undefined);
  const [rows, setRows] = useState<AsnRow[]>([emptyRow(1)]);
  const needsLot = new Set(products.filter((p) => p.lotRequired).map((p) => p.sku));
  const seq = useRef(1);
  const set = (key: number, patch: Partial<AsnRow>) =>
    setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const used = new Set(rows.map((r) => r.sku).filter(Boolean));
  const lines = rows
    .filter((r) => r.sku && r.qty)
    .map((r) => `${r.sku};${r.qty};${r.lot.trim()};${r.skt}`)
    .join("\n");
  const total = rows.reduce((a, r) => a + (Number(r.qty) > 0 ? Number(r.qty) : 0), 0);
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
          <label htmlFor="carrier">Nakliye firması</label>
          <input id="carrier" name="carrier" maxLength={80} />
        </div>
        <div className="field">
          <label htmlFor="cmrNo">CMR no</label>
          <input id="cmrNo" name="cmrNo" maxLength={40} />
        </div>
        <div className="field">
          <label htmlFor="customsRef">Gümrük beyannamesi no (MRN)</label>
          <input id="customsRef" name="customsRef" maxLength={40} />
        </div>
        <div className="field">
          <label htmlFor="freightCost">Nakliye maliyeti (€)</label>
          <input id="freightCost" name="freightCost" inputMode="decimal" placeholder="0,00" />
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
      <fieldset className="asn-rows">
        <legend>Ürünler</legend>
        {products.length === 0 && (
          <p className="muted" style={{ margin: 0 }}>
            Önce ürün kartlarınızı oluşturun (Depo ve Stok) veya CSV yükleyin.
          </p>
        )}
        {products.length > 0 &&
          rows.map((r, i) => (
            <div className="asn-row" key={r.key}>
              <select
                aria-label={`Ürün ${i + 1}`}
                value={r.sku}
                onChange={(e) => set(r.key, { sku: e.target.value })}
              >
                <option value="">Ürün seçin</option>
                {products.map((p) => (
                  <option key={p.sku} value={p.sku} disabled={used.has(p.sku) && p.sku !== r.sku}>
                    {p.sku} · {p.name}
                  </option>
                ))}
              </select>
              <input
                aria-label={`Ürün ${i + 1} adedi`}
                type="number"
                min={1}
                placeholder="Adet"
                value={r.qty}
                onChange={(e) => set(r.key, { qty: e.target.value })}
              />
              <input
                aria-label={`Ürün ${i + 1} parti no`}
                placeholder={needsLot.has(r.sku) ? "Parti no *" : "Parti no"}
                maxLength={40}
                required={needsLot.has(r.sku)}
                value={r.lot}
                onChange={(e) => set(r.key, { lot: e.target.value })}
              />
              <input
                aria-label={`Ürün ${i + 1} SKT`}
                type="date"
                title="Son kullanma tarihi"
                required={needsLot.has(r.sku)}
                value={r.skt}
                onChange={(e) => set(r.key, { skt: e.target.value })}
              />
              <button
                type="button"
                className="linklike"
                aria-label={`Satır ${i + 1} sil`}
                disabled={rows.length === 1}
                onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))}
              >
                Sil
              </button>
            </div>
          ))}
        {products.length > 0 && (
          <div className="row-actions">
            <button
              type="button"
              className="btn btn-o btn-sm"
              onClick={() => setRows((x) => [...x, emptyRow(++seq.current)])}
              disabled={rows.length >= products.length}
            >
              + Ürün ekle
            </button>
            {total > 0 && (
              <span className="muted" style={{ fontSize: 13 }}>
                Toplam {total} adet
              </span>
            )}
          </div>
        )}
        {rows.some((r) => needsLot.has(r.sku)) && (
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            * Gıda ve kozmetik ürünlerinde parti no ve son kullanma tarihi zorunludur.
          </p>
        )}
        <input type="hidden" name="lines" value={lines} />
      </fieldset>
      <div className="field">
        <label htmlFor="linesFile">veya CSV yükleyin (başlıklar: sku;adet;parti;skt)</label>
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
        Zorunlu başlıklar: <span className="mono">sku;ad</span>. İsteğe bağlı:{" "}
        <span className="mono">
          ean;gtip;mensei;net_g;brut_g;uzunluk_mm;genislik_mm;yukseklik_mm;maliyet;fiyat;kategori;uretici;ab_sorumlu;uyari
        </span>
        . Tutarlar € (ör. 12,50). Hatalı satırlar atlanır ve satır numarasıyla listelenir. Stok
        miktarı depoda sayımla girilir.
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
