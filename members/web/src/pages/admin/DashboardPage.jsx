import { useEffect, useState } from "react";
import { Link } from "react-router";
import { adminApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { euros } from "../treasury/money";

// Espaces de la gestion, selon les droits : [lien, titre, description, permissions (une suffit)]
const SPACES = [
  ["/gestion/membres", "Membres", "Fiches, cotisations, invitations", ["members.read_private", "dues.manage"]],
  ["/gestion/tresorerie", "Trésorerie", "Écritures, bilan, défraiements", ["treasury.read"]],
  ["/gestion/tour", "Tour", "Clients, devis, factures", ["tour.read"]],
  ["/instruments", "Instruments", "Parc, réparations, lumières", ["instruments.read"]],
  ["/costumes", "Costumes", "Collections, dotations, prêts, suivi", ["costumes.read", "costumes.manage"]],
  ["/gestion/saisons", "Saisons", "Saison en cours, archives", ["seasons.manage"]],
  ["/gestion/roles", "Rôles et commissions", "Bureau, commissions, droits", ["roles.manage"]],
  ["/gestion/journal", "Journal", "Modifications, connexions, parcours, erreurs", ["audit.read"]],
];

const valueOf = (figure) => (figure.unit === "euros" ? euros(figure.value) : figure.value.toLocaleString("fr-FR"));

/**
 * Accueil de la gestion : ce qui attend le membre selon ses droits, les chiffres de la saison, puis les espaces
 * (membres, trésorerie, tour…) en tuiles.
 */
export const DashboardPage = () => {
  const { can } = useSession();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    adminApi
      .dashboard()
      .then(setData)
      .catch((err) => setError(err.message));
  }, []);

  return (
    <section>
      <h1>Gestion{data?.season && <span className="muted small"> · saison {data.season}</span>}</h1>
      {error && <p className="form-error">{error}</p>}
      {data && (
        <div className="card">
          <h2>À traiter</h2>
          {data.todo.length ? (
            <ul className="todo-list">
              {data.todo.map((t) => (
                <li key={t.key}>
                  <Link to={t.to}>
                    <strong>{t.count}</strong> {t.label}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Rien en attente. 🎉</p>
          )}
        </div>
      )}
      {data?.figures.length > 0 && (
        <div className="figures">
          {data.figures.map((f) => (
            <Link key={f.key} to={f.to} className="figure">
              <strong className={f.unit === "euros" && f.value < 0 ? "negative" : ""}>{valueOf(f)}</strong>
              <span className="small muted">{f.label}</span>
            </Link>
          ))}
        </div>
      )}
      <div className="space-tiles">
        {SPACES.filter(([, , , permissions]) => permissions.some(can)).map(([to, title, description]) => (
          <Link key={to} to={to} className="space-tile">
            <strong>{title}</strong>
            <span className="small muted">{description}</span>
          </Link>
        ))}
      </div>
    </section>
  );
};
