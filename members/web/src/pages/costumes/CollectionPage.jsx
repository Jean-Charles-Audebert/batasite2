import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { costumesApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { CollectionForm } from "./CollectionForm";
import { PieceRow } from "./PieceRow";
import { WearersCard } from "./WearersCard";

/**
 * Fiche d'une collection : photo, description et emplacements fixes, femme (haut, bas, tunique) et homme (haut, bas),
 * chacun avec son stock par taille. Les membres sont habillés depuis les dotations de saison, qui mêlent les pièces
 * de plusieurs collections.
 */
export const CollectionPage = () => {
  const { id } = useParams();
  const { can } = useSession();
  const canManage = can("costumes.manage");
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [mode, setMode] = useState(null); // "edit"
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
  if (!data)
    return (
      <p className="muted" role="status">
        Chargement…
      </p>
    );
  const { collection: c, slots, cuts } = data;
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
  // Emplacements de chaque coupe, avec leur pièce ; un emplacement vide ne se montre qu'à la commission
  const groups = cuts
    .map((cut) => ({
      ...cut,
      slots: slots
        .filter((s) => s.cut === cut.key)
        .map((s) => ({ ...s, piece: c.pieces.find((p) => p.cut === s.cut && p.part === s.part) }))
        .filter((s) => s.piece || canManage),
    }))
    .filter((g) => g.slots.length);
  const addPiece = (slot) =>
    act(async () => update((await costumesApi.addPiece(c.id, { cut: slot.cut, part: slot.part })).collection));

  return (
    <section>
      <Link to="/costumes" className="back-link">
        ← Costumes
      </Link>
      <div className="collection-head">
        {c.photoUrl ? (
          <img src={c.photoUrl} alt={`Costume ${c.name}`} width="160" height="160" />
        ) : (
          <span className="collection-photo-empty">👕</span>
        )}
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
              onChange={(e) =>
                e.target.files[0] && act(async () => update((await costumesApi.uploadPhoto(c.id, e.target.files[0])).collection))
              }
            />
          </label>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => act(async () => update((await costumesApi.update(c.id, { retired: !c.retired })).collection))}
          >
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

      {groups.map((g) => (
        <div key={g.key} className="card">
          <h2>{g.label}</h2>
          <ul className="piece-list">
            {g.slots.map((s) =>
              s.piece ? (
                <PieceRow key={s.part} piece={s.piece} label={s.label} canManage={canManage} onChange={update} />
              ) : (
                <li key={s.part} className="piece-row">
                  <div className="piece-head">
                    <span className="muted">{s.label} : pas dans cette collection</span>
                    <button type="button" className="btn btn-ghost btn-small" onClick={() => addPiece(s)}>
                      + Ajouter
                    </button>
                  </div>
                </li>
              ),
            )}
          </ul>
        </div>
      ))}
      {!c.pieces.length && !canManage && <p className="muted">Aucune pièce dans cette collection.</p>}
      {c.pieces.length > 0 && <WearersCard assignments={assignments} canManage={canManage} onChange={reload} />}
    </section>
  );
};
