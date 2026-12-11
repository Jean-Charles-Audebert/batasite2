// Lignes d'un prêt : une pièce (parmi les collections en service), une taille disponible et une quantité
export const LoanItems = ({ collections, items, onChange }) => {
  const pieces = collections.flatMap((c) => c.pieces.map((p) => ({ ...p, collection: c.name })));
  const set = (index, change) => onChange(items.map((item, i) => (i === index ? { ...item, ...change } : item)));

  return (
    <ul className="loan-items">
      {items.map((item, i) => {
        const piece = pieces.find((p) => p.id === Number(item.pieceId));
        return (
          <li key={i}>
            <select value={item.pieceId} aria-label="Pièce" onChange={(e) => set(i, { pieceId: e.target.value, size: "" })}>
              <option value="">Pièce…</option>
              {collections.map((c) => (
                <optgroup key={c.id} label={c.name}>
                  {c.pieces.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.variant ? ` (${p.variant})` : ""}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <select value={item.size} aria-label="Taille" disabled={!piece} onChange={(e) => set(i, { size: e.target.value })}>
              <option value="">Taille…</option>
              {piece?.stock.map((s) => (
                <option key={s.size} value={s.size} disabled={!s.available}>
                  {s.size} ({s.available} dispo)
                </option>
              ))}
            </select>
            <input
              type="number"
              min="1"
              max="200"
              inputMode="numeric"
              aria-label="Quantité"
              value={item.quantity}
              onChange={(e) => set(i, { quantity: e.target.value })}
            />
            {items.length > 1 && (
              <button
                type="button"
                className="btn btn-ghost btn-small"
                aria-label="Retirer la ligne"
                onClick={() => onChange(items.filter((_, j) => j !== i))}
              >
                ✕
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
};
