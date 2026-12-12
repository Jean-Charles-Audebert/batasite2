import { useEffect, useState } from "react";
import { treasuryApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { AdminBack } from "../admin/AdminBack";
import { EntryCard } from "./EntryCard";
import { EntryForm } from "./EntryForm";
import { Totals } from "./Totals";
import { TreasuryFilters } from "./TreasuryFilters";
import { TreasuryNav } from "./TreasuryNav";
import { useTreasuryQuery, useTreasuryReferences } from "./useTreasury";

/**
 * Écritures d'un exercice : totaux, filtres (type, commission, catégorie, statut) et saisie par la Trésorerie.
 */
export const EntriesPage = () => {
  const { can } = useSession();
  const canManage = can("treasury.manage");
  const { references, error: refError } = useTreasuryReferences();
  const query = useTreasuryQuery(references);
  const [data, setData] = useState(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState(null);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    if (!query.year) return;
    treasuryApi
      .entries(query.query)
      .then(setData)
      .catch((err) => setError(err.message));
    // query.key résume l'exercice et les filtres
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.key, version]);

  if (!references || !data)
    return (
      <p className="muted" role="status">
        {refError || error || "Chargement…"}
      </p>
    );
  const filtered = Object.values(query.filters).some(Boolean);

  return (
    <section className="admin">
      <AdminBack />
      <div className="page-head">
        <h1>Trésorerie</h1>
        {canManage && !adding && (
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
            + Nouvelle écriture
          </button>
        )}
      </div>
      <TreasuryNav />

      {adding && (
        <EntryForm
          references={references}
          onCancel={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            reload();
          }}
        />
      )}

      <TreasuryFilters references={references} query={query} withStatus />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <Totals totals={data.totals} />
      {data.entries.length ? (
        <ul className="entry-list">
          {data.entries.map((entry) => (
            <EntryCard key={entry.id} entry={entry} references={references} canManage={canManage} onChanged={reload} />
          ))}
        </ul>
      ) : (
        <p className="muted">Aucune écriture {filtered ? "ne correspond à ces filtres" : "sur cet exercice"}.</p>
      )}
    </section>
  );
};
