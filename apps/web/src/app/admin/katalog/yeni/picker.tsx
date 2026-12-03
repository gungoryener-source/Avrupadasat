export function VendorPicker({ vendors }: { vendors: { id: string; name: string }[] }) {
  if (!vendors.length) return <p className="muted">Önce bir tedarikçi kaydı gerekli.</p>;
  return (
    <form className="card inline-form">
      <div className="field">
        <label htmlFor="pick-v">Tedarikçi</label>
        <select id="pick-v" name="tedarikci" required defaultValue="">
          <option value="" disabled>
            Seçin
          </option>
          {vendors.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </div>
      <button className="btn" type="submit">
        Devam
      </button>
    </form>
  );
}
