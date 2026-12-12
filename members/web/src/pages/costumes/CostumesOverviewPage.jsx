import { useEffect, useState } from "react";
import { CUT_LABELS } from "./costumeLabels";
import { Link } from "react-router";
import { costumesApi } from "../../lib/api";
import { StockChips } from "./PieceRow";
import { WearersCard } from "./WearersCard";

/**
 * Suivi de la commission Costume : ce qui reste en stock, qui n'a pas de costume cette saison, qui a quoi.
 */
export const CostumesOverviewPage = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = () =>
    costumesApi
      .overview()
      .then(setData)
      .catch((err) => setError(err.message));
  useEffect(() => {
    load();
  }, []);

  if (error) return <p className="form-error">{error}</p>;
  if (!data)
    return (
      <p className="muted" role="status">
        Chargement…
      </p>
    );

  return (
    <section>
      <Link to="/costumes" className="back-link">
        ← Costumes
      </Link>
      <h1>Suivi des costumes</h1>

      <div className="card">
        <h2>Reste en stock</h2>
        {data.collections.map((c) => (
          <div key={c.id} className="overview-collection">
            <h3>
              <Link to={`/costumes/${c.id}`}>{c.name}</Link> <span className="muted small">{c.pieces.reduce((sum, p) => sum + p.available, 0)} dispo</span>
            </h3>
            <ul className="piece-list">
              {c.pieces.map((p) => (
                <li key={p.id}>
                  <span className="small">
                    <strong>{p.name}</strong>
                    {p.cut !== "mixte" && <span className="muted"> · {CUT_LABELS[p.cut]}</span>}
                  </span>
                  <StockChips stock={p.stock} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>
          Sans costume cette saison <span className="pupitre-count">{data.without.length}</span>
        </h2>
        <p className="small">
          {data.without.map((m, i) => (
            <span key={m.id}>
              {i > 0 && ", "}
              <Link to={`/membres/${m.id}`}>{m.displayName}</Link>
            </span>
          ))}
        </p>
      </div>

      <WearersCard title="Qui a quoi" assignments={data.assignments} canManage onChange={load} />
    </section>
  );
};
