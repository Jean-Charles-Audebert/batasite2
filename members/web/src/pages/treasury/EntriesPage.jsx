import { useCallback, useEffect, useState } from "react";
import { treasuryApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { AdminNav } from "../admin/AdminNav";
import { EntryCard } from "./EntryCard";
import { EntryForm } from "./EntryForm";
import { TreasuryNav } from "./TreasuryNav";
import { euros } from "./money";

// L'exercice en cours et les deux précédents : « 2026-2027 », « 2025-2026 »…
const recentYears = (current) => {
  const first = Number(current.slice(0, 4));
  return [0, 1, 2].map((n) => (current.length === 4 ? String(first - n) : `${first - n}-${first - n + 1}`));
};

const NO_FILTERS = { type: "", commission: "", statut: "" };

const Totals = ({ totals }) => (
  <div className="card treasury-totals">
    <div>
      <span className="muted small">Recettes</span>
      <strong>{euros(totals.recettes.reglee)}</strong>
      {totals.recettes.prevue > 0 && <span className="muted small">+ {euros(totals.recettes.prevue)} prévues</span>}
    </div>
    <div>
      <span className="muted small">Dépenses</span>
      <strong>{euros(totals.depenses.reglee)}</strong>
      {totals.depenses.prevue > 0 && <span className="muted small">+ {euros(totals.depenses.prevue)} prévues</span>}
    </div>
    <div>
      <span className="muted small">Solde</span>
      <strong className={totals.solde < 0 ? "negative" : ""}>{euros(totals.solde)}</strong>
      {totals.soldePrevu !== totals.solde && <span className="muted small">{euros(totals.soldePrevu)} prévu</span>}
    </div>
  </div>
);

/**
 * Écritures d'un exercice : totaux, filtres (type, commission, statut) et saisie par la Trésorerie.
 */
export const EntriesPage = () => {
  const { can } = useSession();
  const canManage = can("treasury.manage");
  const [references, setReferences] = useState(null);
  const [year, setYear] = useState(null);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [data, setData] = useState(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    treasuryApi
      .references()
      .then((ref) => {
        setReferences(ref);
        setYear(ref.fiscalYear.current);
      })
      .catch((err) => setError(err.message));
  }, []);

  const load = useCallback(
    () =>
      treasuryApi
        .entries({ exercice: year, ...filters })
        .then(setData)
        .catch((err) => setError(err.message)),
    [year, filters],
  );

  useEffect(() => {
    if (year) load();
  }, [year, load]);

  if (!references || !data)
    return (
      <p className="muted" role="status">
        {error || "Chargement…"}
      </p>
    );
  const setFilter = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const filtered = Object.values(filters).some(Boolean);

  return (
    <section className="admin">
      <div className="page-head">
        <h1>Gestion</h1>
        {canManage && !adding && (
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
            + Nouvelle écriture
          </button>
        )}
      </div>
      <AdminNav />
      <TreasuryNav />

      {adding && (
        <EntryForm
          references={references}
          onCancel={() => setAdding(false)}
          onSaved={async () => {
            setAdding(false);
            await load();
          }}
        />
      )}

      <div className="filters treasury-filters">
        <select value={year} onChange={(e) => setYear(e.target.value)} aria-label="Exercice">
          {recentYears(references.fiscalYear.current).map((y) => (
            <option key={y} value={y}>
              Exercice {y}
            </option>
          ))}
        </select>
        <select value={filters.type} onChange={setFilter("type")} aria-label="Type">
          <option value="">Recettes et dépenses</option>
          <option value="recette">Recettes</option>
          <option value="depense">Dépenses</option>
        </select>
        <select value={filters.commission} onChange={setFilter("commission")} aria-label="Commission">
          <option value="">Commissions</option>
          {references.commissions.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <select value={filters.statut} onChange={setFilter("statut")} aria-label="Statut">
          <option value="">Prévues et réglées</option>
          <option value="prevue">Prévues</option>
          <option value="reglee">Réglées</option>
        </select>
        {filtered && (
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setFilters(NO_FILTERS)}>
            Tout afficher
          </button>
        )}
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <Totals totals={data.totals} />
      {data.entries.length ? (
        <ul className="entry-list">
          {data.entries.map((entry) => (
            <EntryCard key={entry.id} entry={entry} references={references} canManage={canManage} onChanged={load} />
          ))}
        </ul>
      ) : (
        <p className="muted">Aucune écriture {filtered ? "ne correspond à ces filtres" : "sur cet exercice"}.</p>
      )}
    </section>
  );
};
