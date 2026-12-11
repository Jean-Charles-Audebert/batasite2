import { Link } from "react-router";
import { costumesApi } from "../../lib/api";

/**
 * Qui porte quoi dans la collection : pièces attribuées et pas encore rendues, par membre.
 * La commission Costume note les retours ; une pièce d'une saison passée est signalée.
 */
export const WearersCard = ({ title = "Portée par", assignments, canManage, onChange }) => {
  const byMember = new Map();
  for (const a of assignments) {
    if (!byMember.has(a.member.id)) byMember.set(a.member.id, { member: a.member, items: [] });
    byMember.get(a.member.id).items.push(a);
  }
  const giveBack = async (a) => {
    if (!window.confirm(`${a.member.displayName} a rendu « ${a.piece.name} » (${a.size}) ?`)) return;
    await costumesApi.giveBack(a.id);
    onChange();
  };

  return (
    <div className="card">
      <h2>
        {title} <span className="pupitre-count">{byMember.size}</span>
      </h2>
      {!byMember.size && <p className="muted small">Personne ne porte cette collection en ce moment.</p>}
      <ul className="wearer-list">
        {[...byMember.values()].map(({ member, items }) => (
          <li key={member.id}>
            <Link to={`/membres/${member.id}`}>{member.displayName}</Link>
            <span className="stock-chips">
              {items.map((a) => (
                <span
                  key={a.id}
                  className={`chip ${a.pastSeason ? "chip-repair" : ""}`}
                  title={a.pastSeason ? `Pas rendu depuis ${a.season}` : undefined}
                >
                  {title === "Portée par" ? "" : `${a.collection.name} · `}
                  {a.piece.name} {a.size}
                  {a.pastSeason && ` · ${a.season}`}
                  {canManage && (
                    <button
                      type="button"
                      className="chip-action"
                      onClick={() => giveBack(a)}
                      aria-label={`Retour : ${a.piece.name}`}
                    >
                      ↩
                    </button>
                  )}
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};
