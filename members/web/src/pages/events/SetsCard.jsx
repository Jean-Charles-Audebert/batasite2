import { useState } from "react";
import { eventsApi } from "../../lib/api";

const hour = (time) => time?.replace(":", "h");
const emptySet = { startTime: "", endTime: "", kind: "deambulation", place: "" };

// Édition du programme : une ligne par passage
const SetsEditor = ({ event, setKinds, onSaved, onCancel }) => {
  const [rows, setRows] = useState(() => (event.sets.length ? event.sets.map((s) => ({ ...s, endTime: s.endTime || "", place: s.place || "" })) : [emptySet]));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const change = (i, key) => (e) => setRows((list) => list.map((r, n) => (n === i ? { ...r, [key]: e.target.value } : r)));

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSaved((await eventsApi.setSets(event.id, rows.filter((r) => r.startTime))).event);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save}>
      {rows.map((r, i) => (
        <fieldset key={i} className="set-row">
          <legend className="sr-only">Passage {i + 1}</legend>
          <div className="grid-2">
            <div>
              <label htmlFor={`set-${i}-start`}>Début</label>
              <input id={`set-${i}-start`} type="time" value={r.startTime} onChange={change(i, "startTime")} required />
            </div>
            <div>
              <label htmlFor={`set-${i}-end`}>Fin</label>
              <input id={`set-${i}-end`} type="time" value={r.endTime} onChange={change(i, "endTime")} />
            </div>
            <div>
              <label htmlFor={`set-${i}-kind`}>Type</label>
              <select id={`set-${i}-kind`} value={r.kind} onChange={change(i, "kind")}>
                {setKinds.map((k) => (
                  <option key={k.key} value={k.key}>
                    {k.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`set-${i}-place`}>Lieu</label>
              <input id={`set-${i}-place`} value={r.place} maxLength={200} onChange={change(i, "place")} />
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setRows(rows.filter((_, n) => n !== i))}>
            Retirer ce passage
          </button>
        </fieldset>
      ))}
      <button type="button" className="btn btn-secondary btn-small" onClick={() => setRows([...rows, emptySet])}>
        + Ajouter un passage
      </button>
      <p className="form-error" role="alert">
        {error}
      </p>
      <div className="form-actions end">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
          Annuler
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          Enregistrer
        </button>
      </div>
    </form>
  );
};

/**
 * Programme d'une prestation : passages en statique ou en déambulation. Modifiable par les meneurs et le bureau.
 */
export const SetsCard = ({ event, setKinds, canManage, onSaved }) => {
  const [editing, setEditing] = useState(false);
  if (!event.sets.length && !canManage) return null;
  const kindLabel = (key) => setKinds.find((k) => k.key === key)?.label;

  return (
    <div className="card">
      <h2>Programme</h2>
      {editing ? (
        <SetsEditor
          event={event}
          setKinds={setKinds}
          onCancel={() => setEditing(false)}
          onSaved={(saved) => {
            onSaved(saved);
            setEditing(false);
          }}
        />
      ) : (
        <>
          {event.sets.length === 0 && <p className="muted small">Pas encore de programme.</p>}
          <ol className="sets">
            {event.sets.map((s, i) => (
              <li key={i}>
                <strong>
                  {hour(s.startTime)}
                  {s.endTime && ` – ${hour(s.endTime)}`}
                </strong>{" "}
                · {kindLabel(s.kind)}
                {s.place && <span className="muted"> · {s.place}</span>}
              </li>
            ))}
          </ol>
          {canManage && (
            <button type="button" className="btn btn-secondary btn-small" onClick={() => setEditing(true)}>
              Modifier le programme
            </button>
          )}
        </>
      )}
    </div>
  );
};
