import { useState } from "react";
import { eventsApi } from "../../lib/api";
import { embedUrl, parsePosition, positionText } from "./maps";

/**
 * Position sur la carte, facultative. « Trouver sur la carte » cherche le lieu saisi (query) et propose les endroits
 * trouvés : un clic remplit la position (et, avec onPlace, l'adresse), puis la carte permet de vérifier le repère.
 * On peut aussi coller des coordonnées ou un lien de carte (Google Maps, OpenStreetMap).
 */
export const PositionField = ({ id, value, onChange, query = "", onPlace }) => {
  const [places, setPlaces] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const position = parsePosition(value);
  const text = query.trim();

  const find = async () => {
    setBusy(true);
    setError(null);
    try {
      setPlaces((await eventsApi.searchPlaces(text)).places);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };
  const pick = (place) => {
    setPlaces(null);
    if (onPlace) onPlace({ ...place, position: positionText(place.position) });
    else onChange(positionText(place.position));
  };

  return (
    <div className="position-field">
      <label htmlFor={id}>Position sur la carte (facultatif)</label>
      <div className="position-row">
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="46.1594, -1.1514"
          aria-invalid={position === undefined}
        />
        <button type="button" className="btn btn-secondary btn-small" onClick={find} disabled={busy || text.length < 3}>
          {busy ? "Recherche…" : "Trouver sur la carte"}
        </button>
      </div>
      {error && <p className="small form-error">{error}</p>}
      {places && (
        <div className="place-results">
          {places.length ? (
            <>
              <p className="small muted">Choisissez le bon endroit :</p>
              <ul>
                {places.map((p) => (
                  <li key={p.detail}>
                    <button type="button" className="place-result" onClick={() => pick(p)} title={p.detail}>
                      📍 {p.label}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="small muted">Aucun lieu trouvé : précisez la ville, ou collez des coordonnées.</p>
          )}
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setPlaces(null)}>
            Fermer
          </button>
        </div>
      )}
      {position ? (
        <>
          <iframe className="place-map" title="Repère du lieu" src={embedUrl(position)} loading="lazy" />
          <p className="small muted">Vérifiez le repère sur la carte.</p>
        </>
      ) : (
        <p className={`small ${position === undefined ? "form-error" : "muted"}`}>
          {position === undefined
            ? "Position non reconnue."
            : "Cherchez le lieu, ou collez des coordonnées ou un lien de carte. Sans position, pas de carte, mais les itinéraires marchent avec l'adresse."}
        </p>
      )}
    </div>
  );
};
