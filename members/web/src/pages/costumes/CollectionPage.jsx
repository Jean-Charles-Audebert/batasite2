import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { costumesApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { CollectionForm } from "./CollectionForm";
import { PieceForm } from "./PieceForm";
import { PieceRow } from "./PieceRow";
import { WearersCard } from "./WearersCard";

/**
 * Fiche d'une collection : photo, description, pièces par coupe (femme, homme, mixte) et stock par taille. Les
 * membres sont habillés depuis les dotations de saison, qui mêlent les pièces de plusieurs collections.
 */
export const CollectionPage = () => {
  const { id } = useParams();
  const { can } = useSession();
  const canManage = can("costumes.manage");
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [mode, setMode] = useState(null); // "edit" | "piece"
  const [assignments, setAssignments] = useState([]);

  // Collection (stock disponible compris) et qui la porte, rechargés après chaque attribution ou retour
  const reload = () =>
    Promise.all([costumesApi.get(id), costumesApi.assignments(id)])
      .then(([collection, list]) => {
        setData(collection);
        setAssignments(list.assignments);
      })
      .catch((err) => setError(err.message));
  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (error && !data) return <p className="form-error">{error}</p>;
  if (!data) return <p className="muted" role="status">Chargement…</p>;
  const { collection: c, parts, cuts } = data;
  const update = (collection) => {
    setData((d) => ({ ...d, collection }));
    setMode(null);
  };
  const act = async (action) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err.message);
    }
  };
  const groups = cuts.map((cut) => ({ ...cut, pieces: c.pieces.filter((p) => p.cut === cut.key) }));

  return (
    <section>
      <Link to="/costumes" className="back-link">
        ← Costumes
      </Link>
      <div className="collection-head">
        {c.photoUrl ? <img src={c.photoUrl} alt={`Costume ${c.name}`} width="160" height="160" /> : <span className="collection-photo-empty">👕</span>}
        <div>
          <h1>{c.name}</h1>
          {c.retired && <span className="chip chip-off">Retirée</span>}
          {c.description && <p>{c.description}</p>}
        </div>
      </div>

      {canManage && mode === "edit" && (
        <div className="card">
          <CollectionForm collection={c} onCancel={() => setMode(null)} onSaved={update} />
        </div>
      )}
      {canManage && mode === null && (
        <div className="form-actions start">
          <Link to="/costumes/dotations" className="btn btn-primary btn-small">
            Dotations et habillage
          </Link>
          <button type="button" className="btn btn-secondary btn-small" onClick={() => setMode("edit")}>
            Modifier
          </button>
          <label className="btn btn-ghost btn-small">
            {c.photoUrl ? "Changer la photo" : "Ajouter une photo"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              onChange={(e) => e.target.files[0] && act(async () => update((await costumesApi.uploadPhoto(c.id, e.target.files[0])).collection))}
            />
          </label>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => act(async () => update((await costumesApi.update(c.id, { retired: !c.retired })).collection))}>
            {c.retired ? "Remettre en service" : "Retirer"}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() =>
              window.confirm(`Supprimer la collection « ${c.name} » et tout son stock ?`) &&
              act(async () => {
                await costumesApi.remove(c.id);
                navigate("/costumes");
              })
            }
          >
            Supprimer
          </button>
        </div>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {groups
        .filter((g) => g.pieces.length)
        .map((g) => (
          <div key={g.key} className="card">
            <h2>{g.label}</h2>
            <ul className="piece-list">
              {g.pieces.map((p) => (
                <PieceRow key={p.id} collection={c} piece={p} parts={parts} cuts={cuts} canManage={canManage} onChange={update} />
              ))}
            </ul>
          </div>
        ))}
      {!c.pieces.length && <p className="muted">Aucune pièce dans cette collection.</p>}
      {c.pieces.length > 0 && <WearersCard assignments={assignments} canManage={canManage} onChange={reload} />}

      {canManage &&
        (mode === "piece" ? (
          <div className="card">
            <h2>Nouvelle pièce</h2>
            <PieceForm collection={c} parts={parts} cuts={cuts} onCancel={() => setMode(null)} onSaved={update} />
          </div>
        ) : (
          <button type="button" className="btn btn-secondary" onClick={() => setMode("piece")}>
            + Pièce
          </button>
        ))}
    </section>
  );
};
