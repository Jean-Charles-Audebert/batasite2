import { useEffect, useState } from "react";
import { FileLink } from "../../components/FileLink";
import { treasuryApi } from "../../lib/api";
import { AdminBack } from "../admin/AdminBack";
import { Totals } from "./Totals";
import { TreasuryFilters } from "./TreasuryFilters";
import { TreasuryNav } from "./TreasuryNav";
import { euros } from "./money";
import { useTreasuryQuery, useTreasuryReferences } from "./useTreasury";

const monthName = (month) => new Date(`${month}-15T12:00:00`).toLocaleDateString("fr-FR", { month: "short" });

// Répartition en barres : libellé, montant, part en %
const Breakdown = ({ title, groups, kind }) =>
  groups.length > 0 && (
    <div className="card">
      <h2>{title}</h2>
      <ul className="breakdown">
        {groups.map((g) => (
          <li key={g.id ?? "none"}>
            <div className="breakdown-head">
              <span>{g.label}</span>
              <span>
                <strong>{euros(g.amount)}</strong> <span className="muted small">{g.percent} %</span>
              </span>
            </div>
            <div className="breakdown-track">
              <div className={`breakdown-bar bar-${kind}`} style={{ width: `${g.percent}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );

// Recettes et dépenses réglées mois par mois, à l'échelle du plus gros mois
const Months = ({ months }) => {
  const max = Math.max(...months.flatMap((m) => [m.recettes, m.depenses]), 1);
  return (
    <div className="card">
      <h2>Mois par mois</h2>
      <ul className="months">
        {months.map((m) => (
          <li key={m.month} title={`${euros(m.recettes)} de recettes, ${euros(m.depenses)} de dépenses`}>
            <span className="months-label">{monthName(m.month)}</span>
            <span className="months-bars">
              <span className="breakdown-bar bar-recette" style={{ width: `${(m.recettes / max) * 100}%` }} />
              <span className="breakdown-bar bar-depense" style={{ width: `${(m.depenses / max) * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
      <p className="muted small">
        <span className="legend bar-recette" /> Recettes <span className="legend bar-depense" /> Dépenses
      </p>
    </div>
  );
};

/**
 * Bilan d'un exercice : totaux, répartition par catégorie et par commission (montants réglés), mois par mois,
 * et export CSV des écritures filtrées.
 */
export const SummaryPage = () => {
  const { references, error: refError } = useTreasuryReferences();
  const query = useTreasuryQuery(references);
  const [report, setReport] = useState(null);
  // Le bilan porte sur tous les comptes et statuts : seuls l'exercice, le type, la commission et la catégorie comptent
  const overview = { ...query.query, statut: "", compte: "", prestation: "" };
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!query.year) return;
    treasuryApi
      .summary(overview)
      .then(setReport)
      .catch((err) => setError(err.message));
    // query.key résume l'exercice et les filtres
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.key]);

  if (!references || !report)
    return (
      <p className="muted" role="status">
        {refError || error || "Chargement…"}
      </p>
    );
  const { type } = query.filters;

  return (
    <section className="admin">
      <AdminBack />
      <div className="page-head">
        <h1>Trésorerie</h1>
        <FileLink className="btn btn-secondary" href={treasuryApi.csvUrl(overview)} download>
          Exporter en CSV
        </FileLink>
      </div>
      <TreasuryNav />
      <TreasuryFilters references={references} query={query} />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <Totals totals={report.totals} />
      <p className="muted small">Répartitions calculées sur les écritures réglées ({report.count} écritures sur l'exercice).</p>
      {type !== "depense" && <Breakdown title="Recettes par catégorie" groups={report.recettes.byCategory} kind="recette" />}
      {type !== "recette" && <Breakdown title="Dépenses par catégorie" groups={report.depenses.byCategory} kind="depense" />}
      {type !== "recette" && <Breakdown title="Dépenses par commission" groups={report.depenses.byCommission} kind="depense" />}
      {type !== "depense" && <Breakdown title="Recettes par commission" groups={report.recettes.byCommission} kind="recette" />}
      <Months months={report.months} />
    </section>
  );
};
