import { useEffect, useState } from "react";
import { MemberPicker } from "../../components/MemberPicker";
import { costumesApi, eventsApi } from "../../lib/api";
import { dayLabel } from "../events/format";
import { LoanItems } from "./LoanItems";

const emptyItem = { pieceId: "", size: "", quantity: "1" };
const inDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

/**
 * Nouveau prêt ponctuel : à un membre ou à quelqu'un d'extérieur, pour un événement ou non,
 * avec un motif, une date de retour prévue et les pièces prêtées.
 */
export const LoanForm = ({ onCancel, onSaved }) => {
  const [collections, setCollections] = useState(null);
  const [events, setEvents] = useState([]);
  const [external, setExternal] = useState(true);
  const [member, setMember] = useState(null);
  const [form, setForm] = useState({ borrowerName: "", eventId: "", reason: "", dueOn: inDays(14) });
  const [items, setItems] = useState([emptyItem]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  useEffect(() => {
    costumesApi
      .list()
      .then(({ collections: list }) => Promise.all(list.filter((c) => !c.retired).map((c) => costumesApi.get(c.id))))
      .then((details) => setCollections(details.map((d) => d.collection)))
      .catch((err) => setError(err.message));
    eventsApi
      .list()
      .then((d) => setEvents(d.events.filter((e) => e.kind !== "repetition")))
      .catch(() => {});
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { loan } = await costumesApi.lend({
        userId: external ? null : member?.id || null,
        borrowerName: external ? form.borrowerName : null,
        eventId: form.eventId ? Number(form.eventId) : null,
        reason: form.reason,
        dueOn: form.dueOn,
        items: items
          .filter((i) => i.pieceId)
          .map((i) => ({ pieceId: Number(i.pieceId), size: i.size, quantity: Number(i.quantity) })),
      });
      onSaved(loan);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  if (!collections)
    return (
      <p className="muted" role="status">
        {error || "Chargement…"}
      </p>
    );
  return (
    <form onSubmit={submit}>
      <div className="segmented" role="group" aria-label="Emprunteur">
        <button type="button" className={external ? "active" : ""} onClick={() => setExternal(true)}>
          Extérieur
        </button>
        <button type="button" className={external ? "" : "active"} onClick={() => setExternal(false)}>
          Un membre
        </button>
      </div>
      {external ? (
        <>
          <label htmlFor="lf-name">Prêté à</label>
          <input
            id="lf-name"
            value={form.borrowerName}
            onChange={set("borrowerName")}
            placeholder="Association, école, personne…"
            maxLength={120}
            required
          />
        </>
      ) : member ? (
        <p>
          Prêté à <strong>{member.displayName}</strong>{" "}
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setMember(null)}>
            Changer
          </button>
        </p>
      ) : (
        <MemberPicker onPick={setMember} />
      )}
      <label htmlFor="lf-reason">Motif</label>
      <input
        id="lf-reason"
        value={form.reason}
        onChange={set("reason")}
        placeholder="Défilé, spectacle, séance photo…"
        maxLength={300}
        required
      />
      <div className="grid-2">
        <div>
          <label htmlFor="lf-event">Pour l'événement (facultatif)</label>
          <select id="lf-event" value={form.eventId} onChange={set("eventId")}>
            <option value="">Aucun</option>
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.title} · {dayLabel(ev.startsAt)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="lf-due">Retour prévu le</label>
          <input id="lf-due" type="date" value={form.dueOn} min={inDays(0)} onChange={set("dueOn")} required />
        </div>
      </div>
      <h3 className="small">Pièces prêtées</h3>
      <LoanItems collections={collections} items={items} onChange={setItems} />
      <button type="button" className="btn btn-ghost btn-small" onClick={() => setItems((list) => [...list, emptyItem])}>
        + Une autre pièce
      </button>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Annuler
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy || (!external && !member)}>
          Enregistrer le prêt
        </button>
      </div>
    </form>
  );
};
