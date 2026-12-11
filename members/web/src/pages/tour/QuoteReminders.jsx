import { useState } from "react";
import { tourApi } from "../../lib/api";
import { shortDay, todayIso } from "../treasury/money";

/**
 * Relances d'un devis : datées, cochées quand elles sont faites ; la Com' Tour en ajoute.
 */
export const QuoteReminders = ({ quote, canManage, onChange }) => {
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const run = async (action) => {
    setError(null);
    try {
      onChange(await action());
      setForm(null);
    } catch (err) {
      setError(err.message);
    }
  };

  if (!quote.reminders.length && (!canManage || quote.status === "brouillon")) return null;
  return (
    <div className="card">
      <h2>Relances</h2>
      <ul className="reference-list reminder-list">
        {quote.reminders.map((r) => (
          <li key={r.id} className={`reference-row ${r.doneAt ? "is-archived" : ""}`}>
            <label className="check">
              <input
                type="checkbox"
                checked={Boolean(r.doneAt)}
                disabled={!canManage}
                onChange={(e) => run(() => tourApi.markReminder(quote.id, r.id, e.target.checked))}
              />
              <span>
                {shortDay(r.dueOn)}
                <span className="muted small">
                  {r.note && ` · ${r.note}`}
                  {r.doneBy && ` · faite par ${r.doneBy}`}
                </span>
              </span>
            </label>
            {canManage && (
              <span className="row-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  aria-label="Supprimer la relance"
                  onClick={() => run(() => tourApi.removeReminder(quote.id, r.id))}
                >
                  ×
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {error && <p className="form-error">{error}</p>}
      {canManage &&
        (form ? (
          <form
            className="account-form"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => tourApi.addReminder(quote.id, form));
            }}
          >
            <div className="entry-form-row">
              <div>
                <label htmlFor="rm-day">Le</label>
                <input
                  id="rm-day"
                  type="date"
                  value={form.dueOn}
                  onChange={(e) => setForm({ ...form, dueOn: e.target.value })}
                  required
                />
              </div>
              <div>
                <label htmlFor="rm-note">Note</label>
                <input
                  id="rm-note"
                  value={form.note}
                  onChange={(e) => setForm({ ...form, note: e.target.value })}
                  maxLength={300}
                  placeholder="Appeler…"
                />
              </div>
            </div>
            <div className="form-actions">
              <button type="button" className="btn btn-ghost btn-small" onClick={() => setForm(null)}>
                Annuler
              </button>
              <button type="submit" className="btn btn-primary btn-small">
                Prévoir la relance
              </button>
            </div>
          </form>
        ) : (
          <button type="button" className="btn btn-secondary btn-small" onClick={() => setForm({ dueOn: todayIso(), note: "" })}>
            + Prévoir une relance
          </button>
        ))}
    </div>
  );
};
