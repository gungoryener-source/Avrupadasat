import type { getCompany } from "@/server/company";
import { COMPANY_FORM_LABEL, REPRESENTATIVE_ROLES } from "@/server/company";
import { ActionForm, FieldError } from "@/components/panel/ActionForm";
import { Submit } from "@/components/Submit";
import { updateCompanyAction } from "../../../portal-actions";

type Company = Awaited<ReturnType<typeof getCompany>>;
const ymd = (d?: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

export function CompanyForm({ c }: { c: Company }) {
  // Kayıtlılar + boş satırlar (en çok 4 yetkili); boş bırakılan satır kaydedilmez = silinir
  const reps = [
    ...c.representatives,
    ...Array(Math.max(1, 2 - c.representatives.length)).fill({ name: "", role: "" }),
  ].slice(0, 4);
  return (
    <ActionForm action={updateCompanyAction} resetOnOk={false}>
      <input type="hidden" name="tenantId" value={c.id} />
      <div className="field">
        <label htmlFor="c-legal">Ticari unvan</label>
        <input id="c-legal" name="legalName" defaultValue={c.legalName ?? ""} maxLength={200} />
      </div>
      <div className="form-row">
        <div className="field">
          <label htmlFor="c-form">Şirket türü</label>
          <select id="c-form" name="companyForm" defaultValue={c.companyForm ?? ""}>
            <option value="">Belirtilmedi</option>
            {Object.entries(COMPANY_FORM_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="c-reg">Sicil no (HRB/HRA)</label>
          <input
            id="c-reg"
            name="registerNumber"
            defaultValue={c.registerNumber ?? ""}
            maxLength={40}
          />
        </div>
        <div className="field">
          <label htmlFor="c-court">Sicil mahkemesi</label>
          <input
            id="c-court"
            name="registerCourt"
            defaultValue={c.registerCourt ?? ""}
            maxLength={80}
          />
        </div>
        <div className="field">
          <label htmlFor="c-date">Kayıt tarihi</label>
          <input id="c-date" name="registeredAt" type="date" defaultValue={ymd(c.registeredAt)} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="c-addr">İşletme adresi</label>
        <input
          id="c-addr"
          name="businessAddress"
          defaultValue={c.businessAddress ?? ""}
          maxLength={300}
        />
      </div>
      <div className="form-row">
        <div className="field">
          <label htmlFor="c-vat">USt-IdNr.</label>
          <input id="c-vat" name="vatId" defaultValue={c.vatId ?? ""} placeholder="DE123456789" />
          <FieldError name="vatId" />
        </div>
        <div className="field">
          <label htmlFor="c-eori">EORI</label>
          <input
            id="c-eori"
            name="eoriNumber"
            defaultValue={c.eoriNumber ?? ""}
            placeholder="DE1234567890123"
          />
          <FieldError name="eoriNumber" />
        </div>
        <div className="field">
          <label htmlFor="c-lucid">LUCID kayıt no</label>
          <input
            id="c-lucid"
            name="lucidNumber"
            defaultValue={c.lucidNumber ?? ""}
            placeholder="DE1234567890123"
          />
          <FieldError name="lucidNumber" />
        </div>
        <div className="field">
          <label htmlFor="c-weee">WEEE kayıt no</label>
          <input
            id="c-weee"
            name="weeeNumber"
            defaultValue={c.weeeNumber ?? ""}
            placeholder="DE 12345678"
          />
          <FieldError name="weeeNumber" />
        </div>
      </div>
      <div className="form-row">
        <div className="field">
          <label htmlFor="c-vatf">KDV ön beyanı sıklığı</label>
          <select id="c-vatf" name="vatFrequency" defaultValue={c.vatFrequency ?? "MONTHLY"}>
            <option value="MONTHLY">Aylık</option>
            <option value="QUARTERLY">Çeyreklik</option>
          </select>
          <small className="muted">
            Vergi danışmanının belirlediği sıklık (beyan takvimi buna göre).
          </small>
        </div>
        <label className="chk" style={{ alignSelf: "end" }}>
          <input type="checkbox" name="intraEuSupplies" defaultChecked={c.intraEuSupplies} /> AB içi
          B2B satış yapıyor (özet beyan / ZM)
        </label>
        <label className="chk" style={{ alignSelf: "end" }}>
          <input type="checkbox" name="sellsElectronics" defaultChecked={c.sellsElectronics} />{" "}
          Elektrikli/elektronik ürün satıyor (WEEE adımı)
        </label>
        <div className="field">
          <label htmlFor="c-tax">Vergi no (Steuernummer)</label>
          <input
            id="c-tax"
            name="taxNumber"
            placeholder={
              c.taxNumber ? `Kayıtlı: ${c.taxNumber} — değiştirmek için yazın` : "Henüz yok"
            }
            maxLength={30}
            autoComplete="off"
          />
        </div>
      </div>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend>Yetkili temsilciler (Geschäftsführer)</legend>
        <datalist id="rep-roles">
          {REPRESENTATIVE_ROLES.map((r) => (
            <option key={r} value={r} />
          ))}
        </datalist>
        {reps.map((r, i) => (
          <div className="form-row" key={i}>
            <input
              name={`rep${i}name`}
              defaultValue={r.name}
              placeholder="Ad soyad"
              aria-label={`Temsilci ${i + 1} adı`}
            />
            <input
              name={`rep${i}role`}
              defaultValue={r.role}
              placeholder="Görev (ör. Geschäftsführer)"
              list="rep-roles"
              aria-label={`Temsilci ${i + 1} görevi`}
            />
          </div>
        ))}
      </fieldset>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>
        Bir yetkiliyi silmek için adını boşaltın. Müşteri bu bilgileri Şirketim sayfasında görür.
        Vergi numarası şifreli saklanır ve maskeli gösterilir. Değişiklikler denetim kaydına yazılır
        (değerler yazılmaz).
      </p>
      <div>
        <Submit pendingText="Kaydediliyor…">Şirket bilgilerini kaydet</Submit>
      </div>
    </ActionForm>
  );
}
