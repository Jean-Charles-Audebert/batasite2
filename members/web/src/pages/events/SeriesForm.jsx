import { useState } from "react";
import { WEEKDAYS } from "./format";

const today = () => new Date().toISOString().slice(0, 10);
// Fin de saison par défaut : le 30 juin qui suit
const nextJune = () => {
  const now = new Date();
  return `${now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear()}-06-30`;
};

/**
 * Formulaire d'une répétition régulière. Le jour et la date de début ne se choisissent qu'à la création.
 */
export const SeriesForm = ({ series, venues, onSubmit, onCancel }) => {
  const [form, setForm] = useState({
    title: series?.title || "",
    weekday: series?.weekday || 1,
    startTime: series?.startTime || "19:00",
    endTime: series?.endTime || "21:00",
    venueId: series?.venue ? String(series.venue.id) : "",
    startsOn: series?.startsOn || today(),
    endsOn: series?.endsOn || nextJune(),
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const id = (name) => `sf-${series?.id || "new"}-${name}`;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { weekday, startsOn, ...common } = form;
      const data = { ...common, venueId: form.venueId ? Number(form.venueId) : null };
      await onSubmit(series ? data : { ...data, weekday: Number(weekday), startsOn });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <div className="grid-2">
        <div>
          <label htmlFor={id("title")}>Nom</label>
          <input id={id("title")} value={form.title} onChange={set("title")} maxLength={120} required placeholder="Répétition du lundi" />
        </div>
        {!series && (
          <div>
            <label htmlFor={id("weekday")}>Jour</label>
            <select id={id("weekday")} value={form.weekday} onChange={set("weekday")}>
              {WEEKDAYS.map((d, i) => (
                <option key={d} value={i + 1}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label htmlFor={id("start")}>Début</label>
          <input id={id("start")} type="time" value={form.startTime} onChange={set("startTime")} required />
        </div>
        <div>
          <label htmlFor={id("end")}>Fin</label>
          <input id={id("end")} type="time" value={form.endTime} onChange={set("endTime")} required />
        </div>
        <div>
          <label htmlFor={id("venue")}>Lieu habituel</label>
          <select id={id("venue")} value={form.venueId} onChange={set("venueId")}>
            <option value="">—</option>
            {venues
              .filter((v) => !v.archived || String(v.id) === form.venueId)
              .map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
          </select>
        </div>
        {!series && (
          <div>
            <label htmlFor={id("from")}>Première séance à partir du</label>
            <input id={id("from")} type="date" value={form.startsOn} onChange={set("startsOn")} required />
          </div>
        )}
        <div>
          <label htmlFor={id("until")}>Jusqu'au</label>
          <input id={id("until")} type="date" value={form.endsOn} onChange={set("endsOn")} required />
        </div>
      </div>
      <p className="form-error" role="alert">
        {error}
      </p>
      <div className="form-actions end">
        {onCancel && (
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
            Annuler
          </button>
        )}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Enregistrement…" : series ? "Enregistrer" : "Créer les séances"}
        </button>
      </div>
    </form>
  );
};
