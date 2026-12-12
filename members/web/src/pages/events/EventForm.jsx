import { useEffect, useState } from "react";
import { PositionField } from "./PositionField";
import { useSession } from "../../lib/session";
import { positionPayload, positionText } from "./maps";
import { eventsApi } from "../../lib/api";
import { fromInputs, toInputs } from "./format";
import { PrestationFields } from "./PrestationFields";
import { prestationForm, prestationPayload } from "./prestationForm";

const OTHER_PLACE = "autre";

// Valeurs initiales du formulaire, à partir d'un événement existant ou vides
const initialForm = (event, manager) => {
  const start = event ? toInputs(event.startsAt) : { date: "", time: "19:00" };
  return {
    kind: event?.kind || (manager ? "repetition" : "membre"),
    status: event?.status || "confirme",
    title: event?.title || "",
    theme: event?.theme || "",
    date: start.date,
    start: start.time,
    end: event?.endsAt ? toInputs(event.endsAt).time : "",
    venue: event?.venue ? String(event.venue.id) : event?.place ? OTHER_PLACE : "",
    place: event?.place || "",
    position: positionText(event?.position),
    description: event?.description || "",
    accompanistsWanted: event?.accompanistsWanted ?? "",
    ...prestationForm(event),
  };
};

/**
 * Création ou modification d'un événement (meneurs et bureau).
 */
export const EventForm = ({ event, kinds, statuses, onCancel, onSaved }) => {
  // Meneurs et bureau : tous les types et champs ; un membre : un événement de membre, champs simples
  const manager = useSession().can("events.manage");
  const [form, setForm] = useState(() => initialForm(event, manager));
  const [venues, setVenues] = useState([]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    eventsApi
      .venues()
      .then((d) => setVenues(d.venues))
      .catch(() => {});
  }, []);

  const setValue = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const set = (key) => (e) => setValue(key, e.target.value);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const otherPlace = form.venue === OTHER_PLACE;
      const payload = {
        kind: form.kind,
        status: form.status,
        title: form.title,
        theme: form.kind === "repetition" ? form.theme : null,
        startsAt: fromInputs(form.date, form.start),
        endsAt: form.end ? fromInputs(form.date, form.end) : null,
        venueId: form.venue && !otherPlace ? Number(form.venue) : null,
        place: otherPlace ? form.place : null,
        position: otherPlace ? positionPayload(form.position) : null,
        description: form.description,
        accompanistsWanted: form.kind === "prestation" && form.accompanistsWanted !== "" ? Number(form.accompanistsWanted) : null,
        ...(form.kind === "prestation" ? prestationPayload(form) : {}),
      };
      if (!manager) ["status", "theme", "accompanistsWanted"].forEach((k) => delete payload[k]);
      const { event: saved } = event ? await eventsApi.update(event.id, payload) : await eventsApi.create(payload);
      await onSaved(saved);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  // Un lieu archivé reste proposé s'il est déjà celui de l'événement
  const choices = venues.filter((v) => !v.archived || String(v.id) === form.venue);

  return (
    <form className="event-form" onSubmit={submit}>
      <div className="grid-2">
        {manager && (
          <>
            <div>
              <label htmlFor="ef-kind">Type</label>
              <select id="ef-kind" value={form.kind} onChange={set("kind")}>
                {kinds.map((k) => (
                  <option key={k.key} value={k.key}>
                    {k.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ef-status">Statut</label>
              <select id="ef-status" value={form.status} onChange={set("status")}>
                {statuses.map((st) => (
                  <option key={st.key} value={st.key}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
        <div>
          <label htmlFor="ef-title">Titre</label>
          <input id="ef-title" value={form.title} onChange={set("title")} maxLength={120} required />
        </div>
        {form.kind === "repetition" && (
          <div>
            <label htmlFor="ef-theme">Thème (facultatif)</label>
            <input
              id="ef-theme"
              value={form.theme}
              onChange={set("theme")}
              maxLength={120}
              placeholder="Atelier chorée, filage…"
            />
          </div>
        )}
        <div>
          <label htmlFor="ef-date">Date</label>
          <input id="ef-date" type="date" value={form.date} onChange={set("date")} required />
        </div>
        <div className="grid-2">
          <div>
            <label htmlFor="ef-start">Début</label>
            <input id="ef-start" type="time" value={form.start} onChange={set("start")} required />
          </div>
          <div>
            <label htmlFor="ef-end">Fin</label>
            <input id="ef-end" type="time" value={form.end} onChange={set("end")} />
          </div>
        </div>
        <div>
          <label htmlFor="ef-venue">Lieu</label>
          <select id="ef-venue" value={form.venue} onChange={set("venue")}>
            <option value="">—</option>
            {choices.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
            <option value={OTHER_PLACE}>Autre lieu…</option>
          </select>
        </div>
        {form.venue === OTHER_PLACE && (
          <div>
            <label htmlFor="ef-place">Adresse du lieu</label>
            <input id="ef-place" value={form.place} onChange={set("place")} maxLength={200} required />
          </div>
        )}
        {form.venue === OTHER_PLACE && (
          <PositionField
            id="ef-position"
            value={form.position}
            onChange={(v) => setValue("position", v)}
            query={form.place}
            onPlace={(p) => {
              setValue("place", p.label.slice(0, 200));
              setValue("position", p.position);
            }}
          />
        )}
        {form.kind === "prestation" && (
          <div>
            <label htmlFor="ef-acc">Accompagnants souhaités</label>
            <input
              id="ef-acc"
              type="number"
              min="0"
              max="99"
              value={form.accompanistsWanted}
              onChange={set("accompanistsWanted")}
            />
          </div>
        )}
      </div>
      {form.kind === "prestation" && <PrestationFields form={form} set={set} setValue={setValue} />}
      <label htmlFor="ef-desc">Description</label>
      <textarea id="ef-desc" rows="3" maxLength={2000} value={form.description} onChange={set("description")} />
      <p className="form-error" role="alert">
        {error}
      </p>
      <div className="form-actions end">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
          Annuler
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </form>
  );
};
