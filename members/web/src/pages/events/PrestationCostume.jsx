import { useEffect, useState } from "react";
import { Link } from "react-router";
import { costumesApi } from "../../lib/api";

const PARTS = [
  ["Top", "haut"],
  ["Bottom", "bas"],
];

// Pièces d'une partie pour une variante : celles de la variante et celles pour tous
const piecesFor = (collection, part, variant) =>
  collection.pieces.filter((p) => p.part === part && (!p.variant || p.variant === variant)).map((p) => p.name);

/**
 * Costume d'une prestation : haut et bas choisis dans les collections (détaillés par variante, Filles, Garçons…),
 * ou décrits en clair.
 */
export const PrestationCostume = ({ event }) => {
  const [collections, setCollections] = useState({});
  const ids = [...new Set(PARTS.map(([part]) => event[`costume${part}Collection`]?.id).filter(Boolean))];

  useEffect(() => {
    Promise.all(ids.map((id) => costumesApi.get(id)))
      .then((list) => setCollections(Object.fromEntries(list.map(({ collection }) => [collection.id, collection]))))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join(",")]);

  const parts = PARTS.map(([part, key]) => ({ key, ref: event[`costume${part}Collection`], text: event[`costume${part}`] }));
  const chosen = parts.map((p) => (p.ref ? collections[p.ref.id] : null));
  const variants = [...new Set(chosen.filter(Boolean).flatMap((c) => c.variants))];
  const label = (p, collection, variant) => (collection ? piecesFor(collection, p.key, variant).join(" ou ") || null : p.text);
  const line = (variant) =>
    parts
      .map((p, i) => label(p, chosen[i], variant))
      .filter(Boolean)
      .join(" + ");

  return (
    <>
      {parts.some((p) => p.ref) && (
        <span className="muted small">
          {parts
            .filter((p) => p.ref)
            .map((p, i) => (
              <span key={p.key}>
                {i > 0 && " · "}
                {p.key} : <Link to={`/costumes/${p.ref.id}`}>{p.ref.name}</Link>
              </span>
            ))}
        </span>
      )}
      {variants.length ? (
        <ul className="costume-lines">
          {variants.map((v) => (
            <li key={v}>
              <strong>{v} :</strong> {line(v)}
            </li>
          ))}
        </ul>
      ) : (
        <span className="costume-lines">{line(null)}</span>
      )}
    </>
  );
};
