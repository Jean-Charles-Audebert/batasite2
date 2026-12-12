import { useState } from "react";
import { costumesApi } from "../../lib/api";

/**
 * Ajout ou modification d'une pièce : nom, partie (haut, bas ou pièce unique) et coupe (femme, homme ou mixte).
 */
export const PieceForm = ({ collection, piece, parts, cuts, onCancel, onSaved }) => {
  const [form, setForm] = useState({ name: piece?.name || "", part: piece?.part || parts[0].key, cut: piece?.cut || "mixte" });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const listId = `pf-${piece?.id || "new"}`;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = piece ? await costumesApi.updatePiece(piece.id, form) : await costumesApi.addPiece(collection.id, form);
      onSaved(res.collection);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form className="piece-form" onSubmit={submit}>
      <div className="grid-2">
        <div>
          <label htmlFor={`${listId}-name`}>Pièce</label>
          <input id={`${listId}-name`} value={form.name} onChange={set("name")} placeholder="Jupe, chemise…" required maxLength={60} />
        </div>
        <div>
          <label htmlFor={`${listId}-part`}>Partie</label>
          <select id={`${listId}-part`} value={form.part} onChange={set("part")}>
            {parts.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <label htmlFor={`${listId}-cut`}>Coupe</label>
      <select id={`${listId}-cut`} value={form.cut} onChange={set("cut")}>
        {cuts.map((c) => (
          <option key={c.key} value={c.key}>
            {c.label}
          </option>
        ))}
      </select>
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
