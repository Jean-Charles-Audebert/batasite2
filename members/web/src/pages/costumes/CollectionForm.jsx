import { useState } from "react";
import { costumesApi } from "../../lib/api";

/**
 * Création ou modification d'une collection : nom et description.
 */
export const CollectionForm = ({ collection, onCancel, onSaved }) => {
  const [form, setForm] = useState({ name: collection?.name || "", description: collection?.description || "" });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { collection: saved } = collection ? await costumesApi.update(collection.id, form) : await costumesApi.create(form);
      await onSaved(saved);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <label htmlFor="cf-name">Nom</label>
      <input id="cf-name" value={form.name} onChange={set("name")} placeholder="Rouge et noir, Carnaval…" required maxLength={80} />
      <label htmlFor="cf-description">Description (facultatif)</label>
      <textarea id="cf-description" rows={3} value={form.description} onChange={set("description")} maxLength={1000} />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Annuler
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          Enregistrer
        </button>
      </div>
    </form>
  );
};
