import { useState } from "react";

const FIELDS = [
  ["name", "Nom", 120, "Mairie de…, Comité des fêtes…"],
  ["address", "Adresse", 200],
  ["postalCode", "Code postal", 10],
  ["city", "Ville", 80],
  ["email", "E-mail", 160],
  ["phone", "Téléphone", 30],
  ["siret", "SIRET (pour les devis et factures)", 17],
];

/**
 * Coordonnées d'un client : type, nom, adresse, contact général, SIRET et notes.
 */
export const ClientForm = ({ client, kinds, onCancel, onSave }) => {
  const [form, setForm] = useState(() => ({
    kind: client?.kind || kinds[0].key,
    ...Object.fromEntries(FIELDS.map(([key]) => [key, client?.[key] || ""])),
    notes: client?.notes || "",
  }));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave(form);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="card client-form">
      <label htmlFor="cl-kind">Type</label>
      <select id="cl-kind" value={form.kind} onChange={set("kind")}>
        {kinds.map((k) => (
          <option key={k.key} value={k.key}>
            {k.label}
          </option>
        ))}
      </select>
      {FIELDS.map(([key, label, max, placeholder]) => (
        <div key={key}>
          <label htmlFor={`cl-${key}`}>{label}</label>
          <input
            id={`cl-${key}`}
            type={key === "email" ? "email" : "text"}
            value={form[key]}
            onChange={set(key)}
            maxLength={max}
            placeholder={placeholder}
            required={key === "name"}
          />
        </div>
      ))}
      <label htmlFor="cl-notes">Notes (facultatif)</label>
      <textarea id="cl-notes" value={form.notes} onChange={set("notes")} rows={3} maxLength={2000} />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost btn-small" onClick={onCancel}>
          Annuler
        </button>
        <button type="submit" className="btn btn-primary btn-small" disabled={busy}>
          Enregistrer
        </button>
      </div>
    </form>
  );
};
