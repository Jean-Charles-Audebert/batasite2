import { Link } from "react-router";
import { dayLabel } from "./format";

// Rappel de ma réponse, telle qu'enregistrée
const answerLabel = (mine, pupitres) => {
  if (!mine) return "pas de réponse";
  if (mine.answer === "absent") return "absent";
  if (mine.accompanies) return "présent, en accompagnant";
  const pupitre = pupitres.find((p) => p.key === mine.pupitre)?.label;
  return pupitre ? `présent (${pupitre})` : "présent";
};

/**
 * Prestation à moins de deux semaines : les réponses sont closes, le membre passe par un meneur.
 */
export const LockedNotice = ({ event, mine, pupitres }) => {
  const members = event.leaders.filter((l) => l.userId);
  return (
    <div className="card">
      <h2>Ma présence</h2>
      <p>
        Votre réponse : <strong>{answerLabel(mine, pupitres)}</strong>
      </p>
      <p className="notice">
        Les réponses sont closes depuis le {dayLabel(event.locksAt)}, deux semaines avant la prestation. Pour changer votre réponse,
        contactez{" "}
        {members.length ? (
          members.map((l, i) => (
            <span key={l.userId}>
              {i > 0 && (i === members.length - 1 ? " ou " : ", ")}
              <Link to={`/membres/${l.userId}`}>{l.displayName}</Link>
            </span>
          ))
        ) : (
          <>un meneur ou le bureau</>
        )}
        .
      </p>
    </div>
  );
};
