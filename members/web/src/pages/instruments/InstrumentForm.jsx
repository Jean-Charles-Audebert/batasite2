import { useState } from "react";
import { instrumentsApi } from "../../lib/api";
import { useSession } from "../../lib/session";

/**
 * Création ou modification d'un instrument (Com' Instru).
 */
export const InstrumentForm = ({ instrument, pupitres, onCancel, onSaved }) => {
  const { org } = useSession();
  const [form, setForm] = useState({
    code: instrument?.code || "",
    pupitre: instrument?.pupitre || pupitres[0].key,
    weightKg: instrument?.weightKg ?? "",
    hasLight: instrument?.hasLight ?? false,
    hasSticker: instrument?.hasSticker ?? false,
    isPersonal: instrument?.isPersonal ?? false,
    observation: instrument?.observation || "",
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const set = (key) => (e) =>
    setForm((f) => ({ ...f, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload = { ...form, weightKg: form.weightKg === "" ? null : Number(form.weightKg) };
      const { instrument: saved } = instrument
        ? await instrumentsApi.update(instrument.id, payload)
        : await instrumentsApi.create(payload);
      await onSaved(saved);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="instrument-form" onSubmit={submit}>
      <div className="grid-2">
        <div>
          <label htmlFor="if-code">Code</label>
          <input id="if-code" value={form.code} onChange={set("code")} placeholder={org.instrumentCodeExample || ""} required />
        </div>
        <div>
          <label htmlFor="if-pupitre">Pupitre</label>
          <select id="if-pupitre" value={form.pupitre} onChange={set("pupitre")}>
            {pupitres.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="if-weight">Poids (kg)</label>
          <input id="if-weight" type="number" step="0.1" min="0" max="50" value={form.weightKg} onChange={set("weightKg")} />
        </div>
      </div>
      <div className="checks">
        <label className="check">
          <input type="checkbox" checked={form.hasLight} onChange={set("hasLight")} /> Lumière
        </label>
        <label className="check">
          <input type="checkbox" checked={form.hasSticker} onChange={set("hasSticker")} /> Sticker
        </label>
        <label className="check">
          <input type="checkbox" checked={form.isPersonal} onChange={set("isPersonal")} /> Instrument personnel
        </label>
      </div>
      <label htmlFor="if-obs">Observation</label>
      <textarea id="if-obs" rows="2" maxLength={500} value={form.observation} onChange={set("observation")} />
      <p className="form-error" role="alert">
        {error}
      </p>
      <div className="form-actions end">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
          Annuler
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </form>
  );
};
