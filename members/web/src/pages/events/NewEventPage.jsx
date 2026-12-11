import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { eventsApi } from "../../lib/api";
import { EventForm } from "./EventForm";
import { useSession } from "../../lib/session";

/**
 * Nouvel événement : meneurs et bureau (tous types), ou proposition d'un membre (repas, sortie…).
 */
export const NewEventPage = () => {
  const navigate = useNavigate();
  const manager = useSession().can("events.manage");
  const [lists, setLists] = useState(null);

  useEffect(() => {
    eventsApi.list().then(setLists);
  }, []);

  return (
    <section>
      <Link to="/agenda" className="back-link">
        ← Agenda
      </Link>
      <h1>{manager ? "Nouvel événement" : "Proposer un événement"}</h1>
      {!manager && (
        <p className="muted small">
          Un repas, une sortie, un covoiturage pour un festival… Tout le monde est prévenu et peut indiquer s'il vient. Vous pourrez le
          modifier ou le supprimer ; les meneurs et le bureau aussi. Il s'efface tout seul quelques semaines après sa date.
        </p>
      )}
      {lists ? (
        <div className="card">
          <EventForm kinds={lists.kinds} statuses={lists.statuses} onCancel={() => navigate("/agenda")} onSaved={(e) => navigate(`/agenda/${e.id}`)} />
        </div>
      ) : (
        <p className="muted" role="status">
          Chargement…
        </p>
      )}
    </section>
  );
};
