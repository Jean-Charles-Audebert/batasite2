import { useEffect, useState } from "react";
import { Link } from "react-router";
import { costumesApi } from "../../lib/api";
import { outfitPieces, pieceLabel } from "../costumes/costumeLabels";

const names = (outfit) =>
  outfitPieces(outfit)
    .map((p) => pieceLabel({ ...p, cut: "mixte" }))
    .join(" + ");

/**
 * Costume d'une prestation : la dotation d'une saison (chacun voit la tenue de son pupitre, et peut déplier celles
 * des autres), ou haut et bas décrits en clair.
 */
export const PrestationCostume = ({ event }) => {
  const [data, setData] = useState(null);
  const seasonId = event.costumeSeason?.id;

  useEffect(() => {
    if (!seasonId) return;
    costumesApi
      .outfits(seasonId)
      .then(setData)
      .catch(() => {});
  }, [seasonId]);

  if (!seasonId)
    return <span className="costume-lines">{[event.costumeTop, event.costumeBottom].filter(Boolean).join(" + ")}</span>;
  const mine = data?.mine && outfitPieces(data.mine).length ? names(data.mine) : null;
  const defined = data?.outfits.filter((o) => outfitPieces(o).length) || [];

  return (
    <>
      <span>
        <Link to="/costumes/dotations">Dotation de la saison {event.costumeSeason.label}</Link>
      </span>
      {mine && (
        <span className="costume-lines">
          <strong>Votre tenue :</strong> {mine}
        </span>
      )}
      {defined.length > 0 && (
        <details className="small">
          <summary>Tenue de chaque pupitre</summary>
          <ul className="costume-lines">
            {defined.map((o) => (
              <li key={`${o.pupitre}-${o.cut}`}>
                <strong>
                  {o.pupitreLabel} · {o.cutLabel.toLowerCase()} :
                </strong>{" "}
                {names(o)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
};
