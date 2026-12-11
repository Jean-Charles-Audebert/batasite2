import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { eventsApi } from "../../lib/api";
import { EventForm } from "./EventForm";

/**
 * Nouvel événement (meneurs et bureau).
 */
export const NewEventPage = () => {
  const navigate = useNavigate();
  const [kinds, setKinds] = useState(null);

  useEffect(() => {
    eventsApi.list().then((d) => setKinds(d.kinds));
  }, []);

  return (
    <section>
      <Link to="/agenda" className="back-link">
        ← Agenda
      </Link>
      <h1>Nouvel événement</h1>
      {kinds ? (
        <div className="card">
          <EventForm kinds={kinds} onCancel={() => navigate("/agenda")} onSaved={(e) => navigate(`/agenda/${e.id}`)} />
        </div>
      ) : (
        <p className="muted" role="status">
          Chargement…
        </p>
      )}
    </section>
  );
};
