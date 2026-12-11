import { useState } from "react";
import { costumesApi } from "../../lib/api";

const DEFAULT_SIZES = ["XS", "S", "M", "L", "XL", "XXL"];

/**
 * Stock d'une pièce : une quantité par taille. Les tailles habituelles sont proposées ; on peut en ajouter.
 */
export const StockEditor = ({ piece, onCancel, onSaved }) => {
  const initial = new Map(DEFAULT_SIZES.map((s) => [s, 0]));
  piece.stock.forEach((s) => initial.set(s.size, s.quantity));
  const [rows, setRows] = useState([...initial].map(([size, quantity]) => ({ size, quantity: String(quantity) })));
  const [extra, setExtra] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const setQuantity = (size) => (e) => setRows((list) => list.map((r) => (r.size === size ? { ...r, quantity: e.target.value } : r)));
  const addSize = () => {
    const size = extra.trim().toUpperCase();
    if (size && !rows.some((r) => r.size === size)) setRows((list) => [...list, { size, quantity: "1" }]);
    setExtra("");
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const sizes = rows.map((r) => ({ size: r.size, quantity: Number(r.quantity) || 0 }));
      onSaved((await costumesApi.setStock(piece.id, sizes)).collection);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form className="stock-editor" onSubmit={submit}>
      <div className="stock-grid">
        {rows.map((r) => (
          <label key={r.size}>
            <span>{r.size}</span>
            <input type="number" min="0" max="999" inputMode="numeric" value={r.quantity} onChange={setQuantity(r.size)} />
          </label>
        ))}
      </div>
      <div className="inline-field">
        <input value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="Autre taille (38, 10 ans…)" maxLength={20} aria-label="Autre taille" />
        <button type="button" className="btn btn-secondary btn-small" onClick={addSize}>
          Ajouter
        </button>
      </div>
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
          Enregistrer le stock
        </button>
      </div>
    </form>
  );
};
