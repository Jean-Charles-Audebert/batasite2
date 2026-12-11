import { useEffect, useState } from "react";
import { eventsApi } from "../../lib/api";

const percent = (n, total) => Math.round((n / total) * 100);

/**
 * Présences d'un membre sur la saison, par catégorie (chaque série de répétitions, prestations…).
 * Visible par le membre lui-même, les meneurs et le bureau.
 */
export const MemberAttendance = ({ memberId, isMe }) => {
  const [stats, setStats] = useState(null);

  useEffect(() => {
    eventsApi
      .memberStats(memberId)
      .then(setStats)
      .catch(() => setStats(null));
  }, [memberId]);

  if (!stats?.categories.length) return null;
  return (
    <div className="card">
      <h2>Présences {stats.season}</h2>
      <ul className="attendance-stats">
        {stats.categories.map((c) => (
          <li key={c.key}>
            <div className="attendance-stats-head">
              <span>{c.label}</span>
              <strong>{percent(c.present, c.held)} %</strong>
            </div>
            <div className="meter" role="img" aria-label={`${c.present} présences sur ${c.held}`}>
              <span style={{ width: `${percent(c.present, c.held)}%` }} />
            </div>
            <p className="muted small">
              {c.present} sur {c.held}
              {c.absent > 0 && ` · ${c.absent} absence${c.absent > 1 ? "s" : ""}`}
              {c.unanswered > 0 && ` · ${c.unanswered} sans réponse`}
            </p>
          </li>
        ))}
      </ul>
      <p className="muted small">
        Événements passés et confirmés de la saison. Visible uniquement par {isMe ? "vous" : "ce membre"}, les meneurs et le bureau.
      </p>
    </div>
  );
};
