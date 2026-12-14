import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { costumesApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { CollectionForm } from "./CollectionForm";
import { AdminBack } from "../admin/AdminBack";

const CollectionCard = ({ c }) => (
  <li>
    <Link to={`/costumes/${c.id}`} className="collection-card">
      {c.photoUrl ? <img src={c.photoUrl} alt="" width="96" height="96" /> : <span className="collection-photo-empty" aria-hidden="true">👕</span>}
      <span>
        <strong>{c.name}</strong>
        <span className="small">
          {c.pieceCount} pièce{c.pieceCount > 1 ? "s" : ""} · {c.total} en stock
        </span>
      </span>
    </Link>
  </li>
);

/**
 * Collections de costumes : consultables par tous, gérées par la commission Costume.
 */
export const CostumesPage = () => {
  const { can } = useSession();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    costumesApi
      .list()
      .then(setData)
      .catch((err) => setError(err.message));
  }, []);

  if (error) return <p className="form-error">{error}</p>;
  if (!data) return <p className="muted" role="status">Chargement des costumes…</p>;
  const worn = data.collections.filter((c) => !c.retired);
  const retired = data.collections.filter((c) => c.retired);

  return (
    <section>
      <AdminBack />
      <div className="page-head">
        <h1>Costumes</h1>
        <div className="head-actions">
          {(can("costumes.read") || can("costumes.manage")) && (
            <Link to="/costumes/suivi" className="btn btn-secondary">
              Suivi
            </Link>
          )}
          <Link to="/costumes/dotations" className="btn btn-secondary">
            Dotations
          </Link>
          <Link to="/costumes/prets" className="btn btn-secondary">
            Prêts
          </Link>
          {can("costumes.manage") && !creating && (
            <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
              + Collection
            </button>
          )}
        </div>
      </div>
      {creating && (
        <div className="card">
          <h2>Nouvelle collection</h2>
          <CollectionForm onCancel={() => setCreating(false)} onSaved={(c) => navigate(`/costumes/${c.id}`)} />
        </div>
      )}
      <ul className="collection-list">
        {worn.map((c) => (
          <CollectionCard key={c.id} c={c} />
        ))}
      </ul>
      {!worn.length && <p className="muted">Aucune collection pour l'instant.</p>}
      {retired.length > 0 && (
        <>
          <h2>Retirées</h2>
          <ul className="collection-list is-retired">
            {retired.map((c) => (
              <CollectionCard key={c.id} c={c} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
};
