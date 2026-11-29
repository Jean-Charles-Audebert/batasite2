import { useEffect, useState } from "react";
import { Link } from "react-router";
import { repairsApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { Avatar } from "../../components/Identity";
import { RepairStatus } from "./RepairStatus";
import { formatDay } from "./format";

const TYPE_ICONS = { peau: "🥁", lumieres: "💡", autre: "🛠️" };

const VIEWS = [
  { key: "a_prendre", label: "À prendre", count: "a_prendre" },
  { key: "miennes", label: "Mes réparations", count: "miennes", manageOnly: true },
  { key: "en_cours", label: "En cours", count: "en_cours" },
  { key: "resolues", label: "Résolues" },
];

/**
 * Liste des tâches de réparation (Com' Instru) ; consultation pour meneurs et bureau.
 */
export const RepairsPage = () => {
  const { can } = useSession();
  const canManage = can("instruments.manage");
  const [view, setView] = useState("a_prendre");
  const [result, setData] = useState(null);
  const [error, setError] = useState(null);
  // Les données affichées sont celles de l'onglet courant (sinon : chargement)
  const data = result?.view === view ? result : null;

  useEffect(() => {
    let cancelled = false;
    repairsApi
      .list(view)
      .then((d) => !cancelled && setData({ ...d, view }))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [view]);

  return (
    <section className="repairs">
      <Link to="/instruments" className="back-link">
        ← Instruments
      </Link>
      <h1>Réparations</h1>

      <div className="tabs" role="tablist" aria-label="Réparations">
        {VIEWS.filter((v) => !v.manageOnly || canManage).map((v) => (
          <button
            key={v.key}
            type="button"
            role="tab"
            aria-selected={view === v.key}
            className={view === v.key ? "active" : ""}
            onClick={() => setView(v.key)}
          >
            {v.label}
            {v.count && data?.counts?.[v.count] > 0 && <span className="tab-count">{data.counts[v.count]}</span>}
          </button>
        ))}
      </div>

      {error && <p className="form-error">{error}</p>}
      {!data && !error && <p className="muted" role="status">Chargement…</p>}
      {data && !data.repairs.length && (
        <p className="muted empty">
          {view === "a_prendre" ? "Rien à prendre : tout est pris en charge. 🎉" : "Aucune réparation."}
        </p>
      )}

      <ul className="repair-list">
        {data?.repairs.map((r) => (
          <li key={r.id}>
            <Link to={`/reparations/${r.id}`} className="repair-row">
              <span className="repair-icon" aria-hidden="true">
                {TYPE_ICONS[r.type]}
              </span>
              <span className="repair-main">
                <strong>
                  {r.instrument.code} · {r.typeLabel}
                </strong>
                <span className="muted small">
                  Signalé par {r.reporter.displayName} le {formatDay(r.createdAt)}
                  {r.description ? ` — ${r.description}` : ""}
                </span>
              </span>
              <span className="repair-side">
                <RepairStatus status={r.status} />
                {r.assignee && (
                  <span className="assignee" title={`Pris en charge par ${r.assignee.displayName}`}>
                    <Avatar member={r.assignee} size={24} />
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};
