import { useEffect, useState } from "react";
import { Link } from "react-router";
import { eventsApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { KIND_ICONS, STATUS_CHIPS, dayNumber, isClosed, hoursLabel, monthLabel, placeLabel, weekdayShort } from "./format";

const VIEWS = [
  { key: false, label: "À venir" },
  { key: true, label: "Passés" },
];

// Regroupe les événements par mois, dans l'ordre reçu
const byMonth = (events) =>
  events.reduce((groups, e) => {
    const month = monthLabel(e.startsAt);
    const last = groups.at(-1);
    if (last?.month === month) last.events.push(e);
    else groups.push({ month, events: [e] });
    return groups;
  }, []);

/**
 * Agenda de l'association : événements à venir ou passés, par mois.
 */
// Ma réponse : présent, absent, ou à donner pour un événement à venir
const AnswerChip = ({ answer, past }) => {
  if (answer === "present") return <span className="chip chip-free">Présent</span>;
  if (answer === "absent") return <span className="chip chip-off">Absent</span>;
  return past ? null : <span className="chip chip-todo">À répondre</span>;
};

export const AgendaPage = () => {
  const { can } = useSession();
  const [past, setPast] = useState(false);
  const [loaded, setLoaded] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    eventsApi
      .list(past)
      .then((d) => setLoaded({ past, events: d.events }))
      .catch((err) => setError(err.message));
  }, [past]);
  // Liste de la période affichée (rien tant qu'elle n'est pas chargée)
  const events = loaded?.past === past ? loaded.events : null;

  return (
    <section className="agenda">
      <div className="page-head">
        <h1>Agenda</h1>
        <div className="page-actions">
          <Link to="/agenda/abonnement" className="btn btn-secondary">
            S'abonner
          </Link>
          <Link to="/agenda/statistiques" className="btn btn-secondary">
            Statistiques
          </Link>
          {can("events.manage") && (
            <Link to="/agenda/nouveau" className="btn btn-primary">
              + Nouvel événement
            </Link>
          )}
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Période">
        {VIEWS.map((v) => (
          <button
            key={v.label}
            type="button"
            role="tab"
            aria-selected={past === v.key}
            className={past === v.key ? "active" : ""}
            onClick={() => setPast(v.key)}
          >
            {v.label}
          </button>
        ))}
      </div>

      {error && <p className="form-error">{error}</p>}
      {!events && !error && (
        <p className="muted" role="status">
          Chargement…
        </p>
      )}
      {events?.length === 0 && <p className="muted empty">Aucun événement.</p>}

      {events &&
        byMonth(events).map((g) => (
          <div key={g.month}>
            <h2 className="month-title">{g.month}</h2>
            <ul className="event-list">
              {g.events.map((e) => (
                <li key={e.id}>
                  <Link to={`/agenda/${e.id}`} className={`event-row ${isClosed(e) ? "event-cancelled" : ""}`}>
                    <span className="event-date">
                      <span className="small">{weekdayShort(e.startsAt)}</span>
                      <strong>{dayNumber(e.startsAt)}</strong>
                    </span>
                    <span className="event-main">
                      <strong>
                        <span aria-hidden="true">{KIND_ICONS[e.kind]} </span>
                        {e.title}
                      </strong>
                      {e.theme && <span className="small event-theme">{e.theme}</span>}
                      {e.status === "a_confirmer" && <span className="small event-pending">À confirmer</span>}
                      <span className="muted small">
                        {hoursLabel(e)}
                        {placeLabel(e) ? ` · ${placeLabel(e)}` : ""}
                        {e.leaders.length > 0 && ` · avec ${e.leaders.map((l) => l.displayName || l.name).join(", ")}`}
                      </span>
                    </span>
                    {isClosed(e) ? (
                      <span className={`chip ${STATUS_CHIPS[e.status][1]}`}>{STATUS_CHIPS[e.status][0]}</span>
                    ) : (
                      <AnswerChip answer={e.responses.mine} past={past} />
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}

      {can("events.manage") && (
        <p className="agenda-foot">
          <Link to="/agenda/repetitions">Répétitions régulières</Link> · <Link to="/agenda/lieux">Lieux habituels</Link>
        </p>
      )}
    </section>
  );
};
