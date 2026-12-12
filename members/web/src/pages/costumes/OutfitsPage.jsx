import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { costumesApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { DressMember } from "./DressMember";
import { OutfitEditor } from "./OutfitEditor";
import { PART_LABELS, outfitPieces, pieceLabel } from "./costumeLabels";

// Compte rendu de l'habillage d'un pupitre
const DressReport = ({ report }) => (
  <div className="notice success" role="status">
    <p>
      {report.dressed.length} membre{report.dressed.length > 1 ? "s" : ""} habillé{report.dressed.length > 1 ? "s" : ""}
      {report.already > 0 && ` (${report.already} l'étai${report.already > 1 ? "en" : ""}t déjà)`}.
    </p>
    {report.incomplete.length > 0 && (
      <p className="small">
        À compléter à la main (taille inconnue ou épuisée) :{" "}
        {report.incomplete.map((i) => `${i.member} (${i.pieces.join(", ")})`).join(" ; ")}
      </p>
    )}
  </div>
);

const Outfit = ({ outfit, season, canManage, collections, onChanged }) => {
  const [editing, setEditing] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const pieces = outfitPieces(outfit);
  const dress = async () => {
    setError(null);
    try {
      setReport(await costumesApi.dressGroup(outfit.pupitre, outfit.cut));
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <li className="outfit">
      <div className="entry-head">
        <strong>{outfit.cutLabel}</strong>
        <span className="muted small">
          {outfit.dressed}/{outfit.members} habillé{outfit.dressed > 1 ? "s" : ""}
        </span>
      </div>
      {editing ? (
        <OutfitEditor
          season={season}
          outfit={outfit}
          collections={collections}
          onCancel={() => setEditing(false)}
          onSaved={(data) => {
            setEditing(false);
            onChanged(data);
          }}
        />
      ) : (
        <>
          {pieces.length ? (
            <ul className="outfit-pieces small">
              {pieces.map((p) => (
                <li key={p.id}>
                  {PART_LABELS[p.part]} : <Link to={`/costumes/${p.collection.id}`}>{pieceLabel(p)}</Link>{" "}
                  <span className="muted">· {p.collection.name}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">Pas encore de dotation.</p>
          )}
          {canManage && (
            <div className="row-actions">
              <button type="button" className="btn btn-ghost btn-small" onClick={() => setEditing(true)}>
                {pieces.length ? "Modifier" : "Choisir les pièces"}
              </button>
              {season.current && pieces.length > 0 && outfit.dressed < outfit.members && (
                <button type="button" className="btn btn-secondary btn-small" onClick={dress}>
                  Habiller les {outfit.members - outfit.dressed} restant{outfit.members - outfit.dressed > 1 ? "s" : ""}
                </button>
              )}
            </div>
          )}
        </>
      )}
      {report && <DressReport report={report} />}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
};

/**
 * Dotations de saison : pour chaque pupitre, la tenue des femmes et celle des hommes (haut et bas, ou pièce unique,
 * pris dans n'importe quelles collections). Tout le pupitre porte les mêmes pièces, chacun dans sa taille. La
 * commission Costume fixe les dotations et habille un pupitre d'un coup, ou un membre à la fois.
 */
export const OutfitsPage = () => {
  const { can } = useSession();
  const canManage = can("costumes.manage");
  const [seasonId, setSeasonId] = useState("");
  const [data, setData] = useState(null);
  const [collections, setCollections] = useState([]);
  const [dressing, setDressing] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(
    () =>
      costumesApi
        .outfits(seasonId)
        .then(setData)
        .catch((err) => setError(err.message)),
    [seasonId],
  );
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (canManage)
      costumesApi
        .overview()
        .then((d) => setCollections(d.collections))
        .catch(() => {});
  }, [canManage]);

  if (!data)
    return (
      <p className="muted" role="status">
        {error || "Chargement…"}
      </p>
    );
  const pupitres = [...new Set(data.outfits.map((o) => o.pupitre))];

  return (
    <section>
      <Link to="/costumes" className="back-link">
        ← Costumes
      </Link>
      <div className="page-head">
        <h1>Dotations</h1>
        <select value={data.season.id} onChange={(e) => setSeasonId(e.target.value)} aria-label="Saison">
          {data.seasons.map((s) => (
            <option key={s.id} value={s.id}>
              Saison {s.label}
            </option>
          ))}
        </select>
      </div>
      <p className="muted small">
        Chaque pupitre porte la même tenue (femmes et hommes), chacun dans sa taille ; le pupitre d'un membre est celui de son
        instrument principal.
      </p>
      {canManage && data.unknown > 0 && (
        <p className="notice error">
          {data.unknown} membre{data.unknown > 1 ? "s" : ""} sans coupe (femme ou homme) ou sans pupitre : à compléter sur leur
          fiche pour les habiller.
        </p>
      )}
      {canManage && data.season.current && (
        <div className="card">
          {dressing ? (
            <>
              <h2>Habiller un membre</h2>
              <DressMember
                onCancel={() => setDressing(false)}
                onDone={() => {
                  setDressing(false);
                  load();
                }}
              />
            </>
          ) : (
            <button type="button" className="btn btn-secondary" onClick={() => setDressing(true)}>
              Habiller un membre
            </button>
          )}
        </div>
      )}
      {pupitres.map((pupitre) => {
        const outfits = data.outfits.filter((o) => o.pupitre === pupitre);
        return (
          <div key={pupitre} className="card">
            <h2>{outfits[0].pupitreLabel}</h2>
            <ul className="outfit-list">
              {outfits.map((o) => (
                <Outfit
                  key={o.cut}
                  outfit={o}
                  season={data.season}
                  canManage={canManage}
                  collections={collections}
                  onChanged={(updated) => (updated?.outfits ? setData({ ...data, ...updated }) : load())}
                />
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
};
