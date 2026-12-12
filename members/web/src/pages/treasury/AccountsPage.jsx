import { useEffect, useState } from "react";
import { Link } from "react-router";
import { treasuryApi } from "../../lib/api";
import { AdminBack } from "../admin/AdminBack";
import { Transfers } from "./Transfers";
import { TreasuryNav } from "./TreasuryNav";
import { useSession } from "../../lib/session";
import { euros, shortDay } from "./money";
import { recentYears, useTreasuryQuery, useTreasuryReferences } from "./useTreasury";

const Line = ({ label, value, strong, sign = "" }) => (
  <div className="account-line">
    <span>{label}</span>
    <span className={value < 0 && strong ? "negative" : ""}>
      {strong ? <strong>{euros(value)}</strong> : `${sign}${euros(value)}`}
    </span>
  </div>
);

/**
 * Soldes des comptes sur un exercice : solde de départ, recettes et dépenses réglées, virements internes,
 * solde de fin (ou actuel), lien vers les écritures de chaque compte, puis les virements de l'exercice.
 */
export const AccountsPage = () => {
  const { references, error: refError } = useTreasuryReferences();
  const query = useTreasuryQuery(references);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [version, setVersion] = useState(0);
  const { can } = useSession();

  useEffect(() => {
    if (!query.year) return;
    treasuryApi
      .accounts(query.year)
      .then(setData)
      .catch((err) => setError(err.message));
  }, [query.year, version]);

  if (!references || !data)
    return (
      <p className="muted" role="status">
        {refError || error || "Chargement…"}
      </p>
    );
  const current = query.year === references.fiscalYear.current;
  const shown = data.accounts.filter((a) => a.inYear && (!a.archived || a.startBalance || a.endBalance));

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

      <div className="card treasury-totals">
        <div>
          <span className="muted small">Au {shortDay(data.start)}</span>
          <strong>{euros(data.totals.startBalance)}</strong>
        </div>
        <div>
          <span className="muted small">Variation</span>
          <strong>{euros(data.totals.recettes - data.totals.depenses)}</strong>
        </div>
        <div>
          <span className="muted small">{current ? "Aujourd'hui" : `Au ${shortDay(data.end)}`}</span>
          <strong>{euros(data.totals.endBalance)}</strong>
        </div>
      </div>

      {shown.map((a) => (
        <div key={a.id} className="card account-card">
          <div className="card-head">
            <h2>{a.label}</h2>
            {a.isDefault && <span className="chip chip-free">Par défaut</span>}
            {a.archived && <span className="chip chip-off">Archivé</span>}
          </div>
          <Line label={`Solde au ${shortDay(a.from)}`} value={a.startBalance} />
          <Line label="Recettes réglées" value={a.recettes} sign="+ " />
          <Line label="Dépenses réglées" value={a.depenses} sign="− " />
          {a.transfers !== 0 && (
            <Line label="Virements internes" value={Math.abs(a.transfers)} sign={a.transfers > 0 ? "+ " : "− "} />
          )}
          <Line label={current ? "Solde aujourd'hui" : `Solde au ${shortDay(data.end)}`} value={a.endBalance} strong />
          <Link className="small" to={`/gestion/tresorerie?exercice=${query.year}&compte=${a.id}`}>
            Voir les écritures du compte
          </Link>
        </div>
      ))}
      {!shown.length && <p className="muted">Aucun compte sur cet exercice.</p>}
      <Transfers
        transfers={data.transfers}
        accounts={references.accounts}
        canManage={can("treasury.manage")}
        onChange={() => setVersion((v) => v + 1)}
      />
    </section>
  );
};
