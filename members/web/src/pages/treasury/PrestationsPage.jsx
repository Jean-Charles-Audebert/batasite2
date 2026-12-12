import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { claimsApi, treasuryApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { AdminBack } from "../admin/AdminBack";
import { ClaimItem } from "../events/ClaimItem";
import { DocumentLinks } from "../tour/DocumentLinks";
import { TreasuryNav } from "./TreasuryNav";
import { euros, shortDay, withPlanned } from "./money";
import { recentYears, useTreasuryQuery, useTreasuryReferences } from "./useTreasury";

const Prestation = ({ prestation: p, claims, year, statuses, vehicleTypes, canDecide, onChanged }) => (
  <section className="card prestation-balance">
    <div className="card-head">
      <h2>
        <Link to={`/agenda/${p.id}`}>{p.title}</Link>
      </h2>
      {p.status === "a_confirmer" && <span className="chip chip-todo">À confirmer</span>}
    </div>
    <p className="muted small">
      {shortDay(p.day)}
      {p.fee !== null && ` · cachet annoncé ${euros(p.fee)}`}
    </p>
    {(p.quote || p.invoice) && <DocumentLinks quote={p.quote} invoice={p.invoice} />}
    <div className="account-line">
      <span>Recettes</span>
      <span>{withPlanned(p.recettes)}</span>
    </div>
    <div className="account-line">
      <span>Dépenses</span>
      <span>{withPlanned(p.depenses)}</span>
    </div>
    <div className="account-line">
      <span>Solde{p.soldePrevu !== p.solde && ` (prévu : ${euros(p.soldePrevu)})`}</span>
      <strong className={p.solde < 0 ? "negative" : ""}>{euros(p.solde)}</strong>
    </div>
    {claims.length > 0 && (
      <>
        <h3 className="small">Défraiements</h3>
        <ul className="claims-list">
          {claims.map((c) => (
            <ClaimItem
              key={c.id}
              claim={c}
              mine={false}
              statuses={statuses}
              vehicleTypes={vehicleTypes}
              showMember
              canDecide={canDecide}
              onChanged={onChanged}
            />
          ))}
        </ul>
      </>
    )}
    <Link className="small" to={`/gestion/tresorerie?exercice=${year}&prestation=${p.id}`}>
      Voir les écritures de la prestation
    </Link>
  </section>
);

/**
 * Prestations de l'exercice côté trésorerie : solde de chacune (cachet, défraiements, autres frais) et demandes
 * de défraiement à traiter.
 */
export const PrestationsPage = () => {
  const { references, error: refError } = useTreasuryReferences();
  const query = useTreasuryQuery(references);
  const { can } = useSession();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    if (!query.year) return;
    Promise.all([treasuryApi.prestations(query.year), claimsApi.list({})])
      .then(([balances, claims]) => setData({ ...balances, ...claims }))
      .catch((err) => setError(err.message));
  }, [query.year]);
  useEffect(() => {
    load();
  }, [load]);

  if (!references || !data)
    return (
      <p className="muted" role="status">
        {refError || error || "Chargement…"}
      </p>
    );
  const shown = new Set(data.prestations.map((p) => p.id));
  const pending = data.claims.filter((c) => c.status === "demandee" && shown.has(c.event?.id));

  return (
    <section className="admin">
      <AdminBack />
      <h1>Trésorerie</h1>
      <TreasuryNav />
      <div className="filters treasury-filters">
        <select value={query.year} onChange={(e) => query.setYear(e.target.value)} aria-label="Exercice">
          {recentYears(references.fiscalYear.current).map((y) => (
            <option key={y} value={y}>
              Exercice {y}
            </option>
          ))}
        </select>
      </div>
      <p className="muted">
        {pending.length
          ? `${pending.length} défraiement${pending.length > 1 ? "s" : ""} à traiter : ${euros(pending.reduce((s, c) => s + (c.amount || 0), 0))}.`
          : "Aucun défraiement à traiter."}
      </p>
      {data.prestations.map((p) => (
        <Prestation
          key={p.id}
          prestation={p}
          claims={data.claims.filter((c) => c.event?.id === p.id)}
          year={query.year}
          statuses={data.statuses}
          vehicleTypes={data.vehicleTypes}
          canDecide={can("treasury.manage")}
          onChanged={load}
        />
      ))}
      {!data.prestations.length && <p className="muted">Aucune prestation sur cet exercice.</p>}
    </section>
  );
};
