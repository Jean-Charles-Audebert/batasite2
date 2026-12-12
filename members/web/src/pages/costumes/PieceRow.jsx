import { useState } from "react";
import { costumesApi } from "../../lib/api";
import { PieceForm } from "./PieceForm";
import { StockEditor } from "./StockEditor";

// Stock d'une pièce, par taille : disponibles / total
export const StockChips = ({ stock }) =>
  stock.length ? (
    <span className="stock-chips">
      {stock.map((s) => (
        <span key={s.size} className={`chip ${s.available ? "" : "chip-off"}`} title={`${s.available} disponible(s) sur ${s.quantity}`}>
          {s.size} <span className="muted">{s.available}/{s.quantity}</span>
        </span>
      ))}
    </span>
  ) : (
    <span className="muted small">Aucun en stock</span>
  );

/**
 * Une pièce de la collection, avec son stock ; la commission Costume peut la modifier.
 */
export const PieceRow = ({ collection, piece, parts, cuts, canManage, onChange }) => {
  const [mode, setMode] = useState(null); // "stock" | "edit"
  const [error, setError] = useState(null);
  const part = parts.find((p) => p.key === piece.part)?.label;
  const saved = (c) => {
    setMode(null);
    onChange(c);
  };
  const remove = async () => {
    if (!window.confirm(`Supprimer la pièce « ${piece.name} » et son stock ?`)) return;
    try {
      onChange((await costumesApi.removePiece(piece.id)).collection);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <li className="piece-row">
      <div className="piece-head">
        <span>
          <strong>{piece.name}</strong> <span className="muted small">{part}</span>
        </span>
        <span className="small">
          {piece.available} dispo sur {piece.total}
        </span>
      </div>
      {mode === null && <StockChips stock={piece.stock} />}
      {mode === "stock" && <StockEditor piece={piece} onCancel={() => setMode(null)} onSaved={saved} />}
      {mode === "edit" && (
        <PieceForm collection={collection} piece={piece} parts={parts} cuts={cuts} onCancel={() => setMode(null)} onSaved={saved} />
      )}
      {canManage && mode === null && (
        <div className="form-actions start">
          <button type="button" className="btn btn-secondary btn-small" onClick={() => setMode("stock")}>
            Stock
          </button>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setMode("edit")}>
            Modifier
          </button>
          <button type="button" className="btn btn-ghost btn-small" onClick={remove}>
            Supprimer
          </button>
        </div>
      )}
      {error && (
        <p className="form-error small" role="alert">
          {error}
        </p>
      )}
    </li>
  );
};
