import { useState } from "react";
import { Link } from "react-router";
import { eventsApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { Avatar } from "../../components/Identity";

/**
 * Accompagnants d'une prestation : membres présents qui ne jouent pas et invités extérieurs,
 * comparés au nombre souhaité. Tout membre peut inscrire un invité tant que l'événement est ouvert.
 */
export const AccompanistsCard = ({ event, responses, open, onChange }) => {
  const { member, can } = useSession();
  const [name, setName] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const count = responses.accompanists.length + responses.guests.length;
  const wanted = event.accompanistsWanted;

  const send = async (call) => {
    setBusy(true);
    setError(null);
    try {
      onChange((await call()).responses);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const add = async (e) => {
    e.preventDefault();
    if (await send(() => eventsApi.addGuest(event.id, name))) setName("");
  };
  const canRemove = (guest) =>
    open && (guest.addedBy.id === member.id || can("events.manage"));

  return (
    <div className="card">
      <h2>
        Accompagnants{" "}
        <span
          className={`muted small ${wanted && count < wanted ? "missing" : ""}`}
        >
          {count}
          {wanted ? ` sur ${wanted} souhaités` : ""}
        </span>
      </h2>
      <ul className="people">
        {responses.accompanists.map((p) => (
          <li key={p.userId}>
            <Link to={`/membres/${p.userId}`} className="leader">
              <Avatar member={p} size={24} /> {p.displayName}
            </Link>
            {p.comment && <span className="muted small"> · {p.comment}</span>}
          </li>
        ))}
        {responses.guests.map((g) => (
          <li key={`g${g.id}`}>
            <span className="leader">
              <span aria-hidden="true">👤</span> {g.name}
            </span>
            <span className="muted small">
              {" "}
              · invité par {g.addedBy.displayName}
            </span>
            {canRemove(g) && (
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={() =>
                  send(() => eventsApi.removeGuest(event.id, g.id))
                }
                disabled={busy}
                aria-label={`Retirer ${g.name}`}
              >
                ✕
              </button>
            )}
          </li>
        ))}
      </ul>
      {count === 0 && <p className="muted small">Personne pour l'instant.</p>}
      {open && (
        <form onSubmit={add}>
          <label htmlFor="ac-guest">Inscrire un invité extérieur</label>
          <div className="inline-field">
            <input
              id="ac-guest"
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
              placeholder="Bob, ami d'Angèle"
              required
            />
            <button
              type="submit"
              className="btn btn-secondary btn-small"
              disabled={busy}
            >
              Ajouter
            </button>
          </div>
        </form>
      )}
      <p className="form-error" role="alert">
        {error}
      </p>
    </div>
  );
};
