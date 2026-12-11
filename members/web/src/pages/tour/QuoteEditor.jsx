import { useEffect, useState } from "react";
import { tourApi } from "../../lib/api";
import { euros, shortDay } from "../treasury/money";
import { emptyLine } from "./quoteFormat";

const decimal = (text) => Number(String(text).replace(",", "."));

const toForm = (q) => ({
  clientId: String(q.client.id),
  contactId: q.contact ? String(q.contact.id) : "",
  eventId: q.event ? String(q.event.id) : "",
  title: q.title,
  eventDay: q.eventDay || "",
  place: q.place || "",
  notes: q.notes || "",
  lines: q.lines.length
    ? q.lines.map((l) => ({ label: l.label, quantity: String(l.quantity), unitPrice: String(l.unitPrice) }))
    : [emptyLine()],
});

/**
 * Brouillon de devis : client, contact, prestation de l'agenda (facultative), objet, date et lieu, lignes chiffrées
 * (le total se calcule en direct) et conditions pour le client.
 */
export const QuoteEditor = ({ quote, clients, onSaved }) => {
  const [form, setForm] = useState(() => toForm(quote));
  const [client, setClient] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const setLine = (i, key) => (e) =>
    setForm((f) => ({ ...f, lines: f.lines.map((l, j) => (j === i ? { ...l, [key]: e.target.value } : l)) }));

  useEffect(() => {
    tourApi
      .client(form.clientId)
      .then(setClient)
      .catch(() => setClient(null));
  }, [form.clientId]);

  const lines = form.lines.filter((l) => l.label.trim());
  const total = lines.reduce((sum, l) => sum + decimal(l.quantity) * decimal(l.unitPrice || 0), 0);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSaved(
        await tourApi.updateQuote(quote.id, {
          clientId: Number(form.clientId),
          contactId: form.contactId ? Number(form.contactId) : null,
          eventId: form.eventId ? Number(form.eventId) : null,
          title: form.title,
          eventDay: form.eventDay || null,
          place: form.place,
          notes: form.notes,
          lines: lines.map((l) => ({
            label: l.label.trim(),
            quantity: decimal(l.quantity),
            unitPrice: decimal(l.unitPrice || 0),
          })),
        }),
      );
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="card quote-editor">
      <div className="entry-form-row">
        <div>
          <label htmlFor="qe-client">Client</label>
          <select
            id="qe-client"
            value={form.clientId}
            onChange={(e) => setForm((f) => ({ ...f, clientId: e.target.value, contactId: "", eventId: "" }))}
          >
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="qe-contact">À l'attention de</label>
          <select id="qe-contact" value={form.contactId} onChange={set("contactId")}>
            <option value="">—</option>
            {client?.contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <label htmlFor="qe-title">Objet</label>
      <input id="qe-title" value={form.title} onChange={set("title")} required maxLength={160} />
      <label htmlFor="qe-event">Prestation de l'agenda (facultatif)</label>
      <select id="qe-event" value={form.eventId} onChange={set("eventId")}>
        <option value="">Pas encore à l'agenda</option>
        {client?.prestations.map((p) => (
          <option key={p.id} value={p.id}>
            {p.title} · {shortDay(p.day)}
          </option>
        ))}
      </select>
      <div className="entry-form-row">
        <div>
          <label htmlFor="qe-day">Date prévue</label>
          <input id="qe-day" type="date" value={form.eventDay} onChange={set("eventDay")} />
        </div>
        <div>
          <label htmlFor="qe-place">Lieu</label>
          <input id="qe-place" value={form.place} onChange={set("place")} maxLength={200} />
        </div>
      </div>

      <fieldset className="quote-lines">
        <legend>Lignes</legend>
        {form.lines.map((l, i) => (
          <div key={i} className="quote-line">
            <input
              aria-label={`Ligne ${i + 1} : désignation`}
              value={l.label}
              onChange={setLine(i, "label")}
              maxLength={200}
              placeholder="Déambulation (1 h 30)"
            />
            <input
              aria-label={`Ligne ${i + 1} : quantité`}
              value={l.quantity}
              onChange={setLine(i, "quantity")}
              inputMode="decimal"
            />
            <input
              aria-label={`Ligne ${i + 1} : prix unitaire`}
              value={l.unitPrice}
              onChange={setLine(i, "unitPrice")}
              inputMode="decimal"
              placeholder="€"
            />
            <button
              type="button"
              className="attachment-remove"
              aria-label={`Retirer la ligne ${i + 1}`}
              onClick={() => setForm((f) => ({ ...f, lines: f.lines.filter((_, j) => j !== i) }))}
            >
              ×
            </button>
          </div>
        ))}
        <div className="quote-total">
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => setForm((f) => ({ ...f, lines: [...f.lines, emptyLine()] }))}
          >
            + Ligne
          </button>
          <strong>Total : {euros(Number.isFinite(total) ? total : 0)}</strong>
        </div>
      </fieldset>

      <label htmlFor="qe-notes">Conditions et précisions (facultatif)</label>
      <textarea
        id="qe-notes"
        value={form.notes}
        onChange={set("notes")}
        rows={3}
        maxLength={2000}
        placeholder="Repas et boissons pour 25 musiciens…"
      />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="submit" className="btn btn-primary btn-small" disabled={busy}>
          Enregistrer le brouillon
        </button>
      </div>
    </form>
  );
};
