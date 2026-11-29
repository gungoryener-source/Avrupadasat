import { fmtDate } from "@/components/AppShell";
import { STEP_LABEL, STEP_STATUS } from "@/server/labels";
import { registrationState } from "@/server/panel";
import { syncSystemTasks } from "@/server/system-tasks";
import { pendingRegistrations } from "@avrupadasat/core/eu-party";
import { STEP_DOC_KIND } from "@avrupadasat/core/registration-rules";
import { can } from "@avrupadasat/core/roles";
import { getEuParty } from "@/server/eu-party";
import { requireClient } from "@/server/session";
import { EuPartyForm } from "./EuPartyForm";
import Link from "next/link";

export const metadata = { title: "Şirket kuruluşu" };

export default async function CompanyPage() {
  const s = await requireClient();
  const [reg, waiting, party] = await Promise.all([
    registrationState(s.actor.tenantId),
    syncSystemTasks(s.actor.tenantId),
    getEuParty(s.actor.tenantId),
  ]);
  const pending = party ? pendingRegistrations(party) : [];
  const canUpload = can(s.actor.role, "document.write");
  return (
    <>
      <h1>Şirket kuruluşu ve kayıtlar</h1>
      <div className="g2">
        <div className="card">
          <ol className="steps">
            {reg.tasks.map((t) => (
              <li key={t.id}>
                <b>
                  {STEP_LABEL[t.step]}{" "}
                  <span
                    className={`tag ${t.status === "TAMAM" ? "ok" : t.status === "SORUN" ? "red" : t.status === "SURUYOR" ? "warn" : ""}`}
                  >
                    {STEP_STATUS[t.status]}
                  </span>
                </b>
                {t.value && <span className="mono">{t.value}</span>}
                <span>
                  {t.note ?? ""} {t.status !== "BEKLIYOR" && `· ${fmtDate(t.updatedAt)}`}
                  {t.dueAt && t.status !== "TAMAM" && ` · hedef ${fmtDate(t.dueAt)}`}
                </span>
                {t.status !== "TAMAM" && STEP_DOC_KIND[t.step] && canUpload && (
                  <Link
                    href={`/panel/belgeler?yukle=${STEP_DOC_KIND[t.step]}#yukle`}
                    style={{ fontSize: 13 }}
                  >
                    Belge yükle
                  </Link>
                )}
              </li>
            ))}
          </ol>
          {reg.tasks.length === 0 && <p className="muted">Kayıt adımı yok.</p>}
        </div>
        <div className="card">
          <h2 style={{ marginTop: 0, fontSize: 19 }}>
            {reg.salesLocked ? "Numara beklerken" : "Kayıtlar tamam"}
          </h2>
          {reg.salesLocked ? (
            <p className="muted">
              Satış ve ödeme adımları{" "}
              <b>{reg.pendingUnlock.map((p) => STEP_LABEL[p.step]).join(" ve ")}</b> tamamlanınca
              açılır. Panelin geri kalanı şimdiden kullanılabilir:
            </p>
          ) : (
            <p className="alert-ok">Vergi kayıtlarınız tamamlandı; satış adımları açık.</p>
          )}
          <ul className="checklist">
            {waiting.map((w) => (
              <li key={w.id}>
                <span className={`tag ${w.done ? "ok" : "warn"}`}>
                  {w.done ? "Tamam" : "Yapılacak"}
                </span>{" "}
                <Link href={w.href}>{w.title}</Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <h2 id="ab-sorumlu" style={{ marginTop: 32 }}>
        AB sorumlu taraf
      </h2>
      <div className="g2">
        <div>
          <p>
            AB dışında üretilen ürünlerin satılabilmesi için AB&apos;de yerleşik bir sorumlu taraf
            gerekir: ithalatçı (Almanya&apos;daki şirketiniz) veya atadığınız yetkili temsilci. Bu
            kişinin adı ve iletişim bilgisi ürün veya ambalajda ve satış ilanında yer alır.
          </p>
          <p>
            <b>Bu bilgiler girilmeden mal kabul bildirimi (ASN) oluşturulamaz.</b> LUCID ve WEEE
            numaralarınız henüz gelmediyse boş bırakabilirsiniz; sevkiyat hazırlığı devam eder.
          </p>
          {party && pending.length > 0 && (
            <p className="alert-warn" role="note">
              Satışa başlamadan önce gerekli: {pending.join(", ")}.
            </p>
          )}
          <p className="muted" style={{ fontSize: 13 }}>
            Hangi modelin size uygun olduğuna iş ortağımız avukat ve gümrük müşaviriyle birlikte
            karar veriyoruz; bu form hukuki görüş yerine geçmez.
          </p>
        </div>
        <EuPartyForm initial={party} canEdit={can(s.actor.role, "user.manage")} />
      </div>
    </>
  );
}
