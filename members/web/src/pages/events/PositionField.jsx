import { parsePosition } from "./maps";

// Position sur la carte, facultative : coordonnées ou lien de carte collé (Google Maps, OpenStreetMap)
export const PositionField = ({ id, value, onChange }) => {
  const unknown = parsePosition(value) === undefined;
  return (
    <div>
      <label htmlFor={id}>Position sur la carte (facultatif)</label>
      <input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder="46.1594, -1.1514" aria-invalid={unknown} />
      <p className={`small ${unknown ? "form-error" : "muted"}`}>
        {unknown
          ? "Position non reconnue."
          : "Collez les coordonnées (clic droit sur le lieu dans Google Maps) ou un lien de carte. Sans position, pas de carte, mais les itinéraires marchent avec l'adresse."}
      </p>
    </div>
  );
};
