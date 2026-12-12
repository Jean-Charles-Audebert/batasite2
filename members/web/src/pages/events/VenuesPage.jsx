import { useEffect, useState } from "react";
import { Link } from "react-router";
import { eventsApi } from "../../lib/api";
import { PositionField } from "./PositionField";
import { positionPayload, positionText } from "./maps";

const VenueRow = ({ venue, onSaved }) => {
  const [form, setForm] = useState({ name: venue.name, address: venue.address || "", position: positionText(venue.position) });
  const [error, setError] = useState(null);
  const dirty = form.name !== venue.name || form.address !== (venue.address || "") || form.position !== positionText(venue.position);

  const save = async (changes) => {
    setError(null);
    try {
      onSaved((await eventsApi.updateVenue(venue.id, changes())).venue);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <li className={`card venue-row ${venue.archived ? "venue-archived" : ""}`}>
      <div className="grid-2">
        <input aria-label="Nom" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={80} />
        <input
          aria-label="Adresse"
          placeholder="Adresse"
          value={form.address}
          onChange={(e) => setForm({ ...form, address: e.target.value })}
          maxLength={200}
        />
      </div>
      <PositionField
        id={`venue-${venue.id}-position`}
        value={form.position}
        onChange={(position) => setForm({ ...form, position })}
        query={[form.name, form.address].join(" ")}
        onPlace={(p) => setForm({ ...form, position: p.position, address: form.address || p.label.slice(0, 200) })}
      />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions end">
        {dirty && (
          <button type="button" className="btn btn-primary btn-small" onClick={() => save(() => ({ ...form, position: positionPayload(form.position) }))}>
            Enregistrer
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-small" onClick={() => save(() => ({ archived: !venue.archived }))}>
          {venue.archived ? "Réactiver" : "Archiver"}
        </button>
      </div>
    </li>
  );
};

/**
 * Lieux habituels proposés à la création des événements (meneurs et bureau).
 */
export const VenuesPage = () => {
  const [venues, setVenues] = useState(null);
  const [form, setForm] = useState({ name: "", address: "", position: "" });
  const [error, setError] = useState(null);

  useEffect(() => {
    eventsApi.venues().then((d) => setVenues(d.venues));
  }, []);

  const replace = (saved) => setVenues((list) => list.map((v) => (v.id === saved.id ? saved : v)));

  const add = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      const { venue } = await eventsApi.createVenue({ ...form, position: positionPayload(form.position) });
      setVenues((list) => [...list, venue]);
      setForm({ name: "", address: "", position: "" });
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section>
      <Link to="/agenda" className="back-link">
        ← Agenda
      </Link>
      <h1>Lieux habituels</h1>
      <p className="muted small">Un lieu archivé n'est plus proposé, mais reste affiché sur les événements passés.</p>

      {!venues && (
        <p className="muted" role="status">
          Chargement…
        </p>
      )}
      <ul className="venue-list">
        {venues?.map((v) => (
          <VenueRow key={v.id} venue={v} onSaved={replace} />
        ))}
      </ul>

      <form className="card" onSubmit={add}>
        <h2>Nouveau lieu</h2>
        <div className="grid-2">
          <div>
            <label htmlFor="nv-name">Nom</label>
            <input id="nv-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={80} required />
          </div>
          <div>
            <label htmlFor="nv-address">Adresse</label>
            <input id="nv-address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} maxLength={200} />
          </div>
        </div>
        <PositionField
          id="nv-position"
          value={form.position}
          onChange={(position) => setForm({ ...form, position })}
          query={[form.name, form.address].join(" ")}
          onPlace={(p) => setForm({ ...form, position: p.position, address: form.address || p.label.slice(0, 200) })}
        />
        <p className="form-error" role="alert">
          {error}
        </p>
        <div className="form-actions end">
          <button type="submit" className="btn btn-primary">
            Ajouter
          </button>
        </div>
      </form>
    </section>
  );
};
