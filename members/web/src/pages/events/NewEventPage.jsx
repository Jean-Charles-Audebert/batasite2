import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { eventsApi } from "../../lib/api";
import { EventForm } from "./EventForm";

/**
 * Nouvel événement (meneurs et bureau).
 */
export const NewEventPage = () => {
  const navigate = useNavigate();
  const [lists, setLists] = useState(null);

  useEffect(() => {
    eventsApi.list().then(setLists);
  }, []);

  return (
    <section>
      <Link to="/agenda" className="back-link">
        ← Agenda
      </Link>
      <h1>Nouvel événement</h1>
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
