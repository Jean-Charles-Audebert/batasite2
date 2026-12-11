// L'exercice en cours et les deux précédents : « 2026-2027 », « 2025-2026 »…
const recentYears = (current) => {
  const first = Number(current.slice(0, 4));
  return [0, 1, 2].map((n) => (current.length === 4 ? String(first - n) : `${first - n}-${first - n + 1}`));
};

/**
 * Filtres de la trésorerie : exercice, type, commission, catégorie (limitée à la commission et au type choisis),
 * et statut si withStatus.
 */
export const TreasuryFilters = ({ references, query, withStatus = false }) => {
  const { year, filters, setYear, setFilter, reset } = query;
  const set = (key) => (e) => setFilter(key, e.target.value);
  const categories = references.categories.filter(
    (c) =>
      (!filters.commission || String(c.commissionId) === filters.commission) &&
      (!filters.type || c.kind === "les_deux" || c.kind === filters.type),
  );
  const filtered = Object.values(filters).some(Boolean);

  return (
    <div className="filters treasury-filters">
      <select value={year} onChange={(e) => setYear(e.target.value)} aria-label="Exercice">
        {recentYears(references.fiscalYear.current).map((y) => (
          <option key={y} value={y}>
            Exercice {y}
          </option>
        ))}
      </select>
      <select value={filters.type} onChange={set("type")} aria-label="Type">
        <option value="">Recettes et dépenses</option>
        <option value="recette">Recettes</option>
        <option value="depense">Dépenses</option>
      </select>
      <select value={filters.commission} onChange={set("commission")} aria-label="Commission">
        <option value="">Commissions</option>
        {references.commissions.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
      <select value={filters.categorie} onChange={set("categorie")} aria-label="Catégorie">
        <option value="">Catégories</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
      {withStatus && (
        <select value={filters.statut} onChange={set("statut")} aria-label="Statut">
          <option value="">Prévues et réglées</option>
          <option value="prevue">Prévues</option>
          <option value="reglee">Réglées</option>
        </select>
      )}
      {filtered && (
        <button type="button" className="btn btn-ghost btn-small" onClick={reset}>
          Tout afficher
        </button>
      )}
    </div>
  );
};
