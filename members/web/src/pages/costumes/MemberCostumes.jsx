import { useEffect, useState } from "react";
import { Link } from "react-router";
import { costumesApi } from "../../lib/api";
import { dayLabel } from "../events/format";

/**
 * Carte « Costumes » d'une fiche membre : pièces portées (par collection) et prêts en cours.
 * Sans rien à montrer, la carte n'apparaît que sur sa propre fiche.
 */
export const MemberCostumes = ({ memberId, isMe }) => {
  const [data, setData] = useState(null);

  useEffect(() => {
    costumesApi
      .ofMember(memberId)
      .then(setData)
      .catch(() => setData({ assignments: [], loans: [] }));
  }, [memberId]);

  if (!data || (!isMe && !data.assignments.length && !data.loans.length)) return null;
  const byCollection = new Map();
  for (const a of data.assignments) {
    if (!byCollection.has(a.collection.id)) byCollection.set(a.collection.id, { collection: a.collection, items: [] });
    byCollection.get(a.collection.id).items.push(a);
  }

  return (
    <div className="card">
      <h2>Costumes</h2>
      {!byCollection.size && <p className="muted small">Aucun costume attribué pour l'instant.</p>}
      <ul className="wearer-list">
        {[...byCollection.values()].map(({ collection, items }) => (
          <li key={collection.id}>
            <Link to={`/costumes/${collection.id}`}>{collection.name}</Link>
            <span className="stock-chips">
              {items.map((a) => (
                <span key={a.id} className={`chip ${a.pastSeason ? "chip-repair" : ""}`}>
                  {a.piece.name} {a.size}
                  {a.pastSeason && ` · à rendre (${a.season})`}
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
      {data.loans.map((l) => (
        <p key={l.id} className="small">
          <strong>Prêt :</strong> {l.items.map((i) => `${i.quantity} × ${i.piece} ${i.size}`).join(", ")} · retour prévu le{" "}
          {dayLabel(l.dueOn)}
          {l.overdue && <span className="chip chip-repair">En retard</span>}
        </p>
      ))}
      <Link to="/costumes" className="small">
        Voir les collections
      </Link>
    </div>
  );
};
