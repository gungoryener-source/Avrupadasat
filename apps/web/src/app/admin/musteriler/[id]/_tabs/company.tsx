import { STEP_ORDER, STEP_RULE_NOTE, stepApplies } from "@avrupadasat/core/registration-rules";
import { can } from "@avrupadasat/core/roles";
import { forTenant } from "@avrupadasat/db";
import { fmtDate } from "@/components/AppShell";
import { FilingForm, VatDeadlinesButton } from "@/components/panel/TaxForms";
import { Badge, Card, WorkBadge } from "@/components/panel/ui";
import { Submit } from "@/components/Submit";
import { nowMs } from "@/server/clock";
import {
  COMPANY_FORM_LABEL,
  getCompany,
  listFilings,
  stepGaps,
  stepValues,
  TAX_KIND_LABEL,
} from "@/server/company";
import { staffOptions } from "@/server/admin-data";
import { db } from "@/server/db";
import { DOC_KIND_LABEL } from "@/server/documents";
import { ensureRegistrationSteps } from "@/server/registration";
import { STEP_LABEL, STEP_STATUS } from "@/server/labels";
import { CompanyForm } from "./CompanyForm";
import { RegistrationStepForm } from "./RegistrationStepForm";
import type { TabCtx } from "./ctx";

export async function CompanyTab({ tenantId, actor }: TabCtx) {
  const manage = can(actor.role, "tenant.manage");
  // Şirket türü / elektronik değiştiyse yeni uygulanan adımlar eklenir
  if (manage) await ensureRegistrationSteps(tenantId);
  const [c, rawSteps, filings, staff, docs] = await Promise.all([
    getCompany(tenantId),
    forTenant(db(), tenantId).registrationTask.findMany(),
    can(actor.role, "tax.read") ? listFilings(tenantId) : Promise.resolve([]),
    manage ? staffOptions() : Promise.resolve([]),
    manage
      ? forTenant(db(), tenantId).document.findMany({
          orderBy: { createdAt: "desc" },
          take: 100,
          select: { id: true, filename: true, kind: true },
        })
      : Promise.resolve([]),
  ]);
  const steps = rawSteps.sort((a, b) => STEP_ORDER.indexOf(a.step) - STEP_ORDER.indexOf(b.step));
  const rule = { companyForm: c.companyForm, sellsElectronics: c.sellsElectronics };
  const docOpts = docs.map((d) => ({
    value: d.id,
    label: `${DOC_KIND_LABEL[d.kind]} · ${d.filename}`,
  }));
  const taxWrite = can(actor.role, "tax.write");
  const gaps = stepGaps(c, steps);
  const values = stepValues(c);
  const now = nowMs();
  return (
    <div className="grid grid-main">
      <div className="grid" style={{ alignContent: "start" }}>
        <Card title="Şirket profili">
          {manage ? (
            <CompanyForm c={c} />
          ) : (
            <dl className="kv">
              <dt>Unvan</dt>
              <dd>{c.legalName ?? "—"}</dd>
              <dt>Tür</dt>
              <dd>{c.companyForm ? COMPANY_FORM_LABEL[c.companyForm] : "—"}</dd>
              <dt>Sicil</dt>
              <dd>{c.registerNumber ? `${c.registerNumber} · ${c.registerCourt ?? ""}` : "—"}</dd>
              <dt>USt-IdNr.</dt>
              <dd>{c.vatId ?? "—"}</dd>
              <dt>EORI</dt>
              <dd>{c.eoriNumber ?? "—"}</dd>
              <dt>LUCID</dt>
              <dd>{c.lucidNumber ?? "—"}</dd>
              <dt>Vergi no</dt>
              <dd>{c.taxNumber ?? "—"}</dd>
            </dl>
          )}
        </Card>
        {can(actor.role, "tax.read") && (
          <Card
            title="Vergi takvimi"
            action={taxWrite ? <VatDeadlinesButton tenantId={tenantId} /> : undefined}
          >
            {filings.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                Takvimde beyan yok.
              </p>
            ) : (
              <div className="tw" style={{ border: 0 }}>
                <table className="tbl tbl-stack">
                  <thead>
                    <tr>
                      <th>Beyan</th>
                      <th>Dönem</th>
                      <th>Son tarih</th>
                      <th>Durum</th>
                      {taxWrite && <th />}
                    </tr>
                  </thead>
                  <tbody>
                    {filings.map((f) => (
                      <tr key={f.id}>
                        <td>{TAX_KIND_LABEL[f.kind] ?? f.kind}</td>
                        <td className="mono" data-l="Dönem">
                          {f.period}
                        </td>
                        <td data-l="Son tarih">
                          {fmtDate(f.dueAt)}{" "}
                          {f.status !== "COMPLETED" && f.dueAt.getTime() < now && (
                            <Badge tone="red">Geçti</Badge>
                          )}
                        </td>
                        <td data-l="Durum">
                          <WorkBadge status={f.status} />
                        </td>
                        {taxWrite && (
                          <td>
                            <details className="drawer">
                              <summary>Düzenle</summary>
                              <FilingForm tenantId={tenantId} filing={f} />
                            </details>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {taxWrite && (
              <details className="drawer" style={{ marginTop: 12 }}>
                <summary>+ Beyan ekle</summary>
                <FilingForm tenantId={tenantId} />
              </details>
            )}
          </Card>
        )}
      </div>
      <Card title="Kuruluş ve kayıt adımları">
        <ul className="ls">
          {steps.map((r) => {
            const applies = stepApplies(r.step, rule);
            return (
              <li
                key={r.id}
                style={{ display: "block", opacity: r.notRequired || !applies ? 0.6 : 1 }}
              >
                <div className="ls-main" style={{ marginBottom: 6 }}>
                  <b>
                    {STEP_LABEL[r.step]}{" "}
                    {r.notRequired ? (
                      <Badge>Gerekli değil</Badge>
                    ) : !applies ? (
                      <Badge>Bu firma türüne uygulanmıyor</Badge>
                    ) : null}
                  </b>
                  <small>
                    {STEP_RULE_NOTE[r.step] ? `${STEP_RULE_NOTE[r.step]} · ` : ""}
                    {r.dueAt ? `Hedef ${fmtDate(r.dueAt)} · ` : ""}
                    {r.assigneeId
                      ? `Sorumlu: ${staff.find((x) => x.value === r.assigneeId)?.label ?? "—"} · `
                      : ""}
                    Güncellendi {fmtDate(r.updatedAt)}
                  </small>
                </div>
                {gaps.has(r.step) && (
                  <p className="alert-warn" style={{ margin: "0 0 8px", fontSize: 13 }}>
                    &quot;Tamam&quot; görünüyor ama şirket kaydında eksik:{" "}
                    {gaps.get(r.step)!.join(", ")}. Müşteri bu bilgiyi göremez; lütfen girin.
                  </p>
                )}
                {manage ? (
                  <RegistrationStepForm
                    tenantId={tenantId}
                    step={r.step}
                    status={r.status}
                    note={r.note}
                    values={values}
                    taxHint={c.taxNumber}
                    ibanHint={c.iban}
                    dueAt={r.dueAt ? r.dueAt.toISOString().slice(0, 10) : ""}
                    assigneeId={r.assigneeId}
                    documentId={r.documentId}
                    notRequired={r.notRequired}
                    staff={staff}
                    docs={docOpts}
                  />
                ) : (
                  <Badge>{STEP_STATUS[r.status]}</Badge>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
