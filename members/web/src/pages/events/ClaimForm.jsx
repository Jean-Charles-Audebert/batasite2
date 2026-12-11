import { useState } from "react";
import { claimsApi } from "../../lib/api";
import { euros } from "../treasury/money";

const decimal = (text) => Number(String(text).replace(",", "."));
const kmLabel = (km) => `${String(km).replace(".", ",")} km`;

/**
 * Demande de défraiement : un trajet (véhicule, personnes à bord ; les km aller-retour sont ceux de la prestation,
 * fixés par le bureau, ou à défaut par la trésorerie ; le montant suit le barème) ou un frais (péage, parking…)
 * au montant du ticket. Avec `members`, la trésorerie l'établit pour un membre, rattachée ou non à une prestation
 * (`prestations`), et saisit elle-même les km.
 */
export const ClaimForm = ({ eventId, tripKm, claim, vehicleTypes, members, prestations, onCancel, onSaved }) => {
  const forMember = Boolean(members);
  const vehicles = vehicleTypes.filter((v) => !v.archived || v.id === claim?.vehicle?.id);
  const [form, setForm] = useState({
    kind: claim?.kind || "trajet",
    label: claim?.label || "",
    vehicleTypeId: String(claim?.vehicle?.id || vehicles[0]?.id || ""),
    passengers: claim?.passengers ? String(claim.passengers) : "",
    amount: claim?.kind === "frais" ? String(claim.amount) : "",
    notes: claim?.notes || "",
    userId: "",
    eventId: "",
    distanceKm: "",
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const vehicle = vehicles.find((v) => String(v.id) === form.vehicleTypeId);
  const km = forMember ? decimal(form.distanceKm) || prestations.find((p) => String(p.id) === form.eventId)?.tripKm : tripKm;
  const tripAmount = vehicle && km > 0 ? Math.round(km * vehicle.ratePerKm * 100) / 100 : null;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const common = { kind: form.kind, label: form.label, notes: form.notes };
    const data =
      form.kind === "trajet"
        ? {
            ...common,
            vehicleTypeId: Number(form.vehicleTypeId),
            ...(form.passengers && { passengers: Number(form.passengers) }),
            ...(forMember && form.distanceKm && { distanceKm: decimal(form.distanceKm) }),
          }
        : { ...common, amount: decimal(form.amount) };
    try {
      const saved = claim
        ? await claimsApi.update(claim.id, data)
        : await claimsApi.create(
            forMember
              ? { ...data, userId: Number(form.userId), eventId: form.eventId ? Number(form.eventId) : null }
              : { ...data, eventId },
          );
      await onSaved(saved);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="claim-form">
      {forMember && (
        <div className="entry-form-row">
          <div>
            <label htmlFor="cf-member">Membre</label>
            <select id="cf-member" value={form.userId} onChange={set("userId")} required>
              <option value="">Choisir…</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cf-event">Prestation</label>
            <select id="cf-event" value={form.eventId} onChange={set("eventId")}>
              <option value="">Hors prestation</option>
              {prestations.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
      <div className="segmented" role="group" aria-label="Type de défraiement">
        {[
          ["trajet", "Trajet"],
          ["frais", "Frais (péage, parking…)"],
        ].map(([key, text]) => (
          <button
            key={key}
            type="button"
            className={form.kind === key ? "active" : ""}
            onClick={() => setForm((f) => ({ ...f, kind: key }))}
          >
            {text}
          </button>
        ))}
      </div>
      {form.kind === "trajet" ? (
        <>
          <label htmlFor="cf-vehicle">Véhicule</label>
          <select id="cf-vehicle" value={form.vehicleTypeId} onChange={set("vehicleTypeId")} required>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label} : {String(v.ratePerKm).replace(".", ",")} €/km
              </option>
            ))}
          </select>
          {vehicle?.minPassengers && (
            <p className="muted small">Remboursé à partir de {vehicle.minPassengers} personnes à bord, conducteur compris.</p>
          )}
          <div className="entry-form-row">
            <div>
              <label htmlFor="cf-passengers">Personnes à bord</label>
              <input
                id="cf-passengers"
                type="number"
                min={1}
                max={9}
                value={form.passengers}
                onChange={set("passengers")}
                required={Boolean(vehicle?.minPassengers)}
              />
            </div>
            {forMember && (
              <div>
                <label htmlFor="cf-km">Km aller-retour</label>
                <input
                  id="cf-km"
                  value={form.distanceKm}
                  onChange={set("distanceKm")}
                  inputMode="decimal"
                  pattern="\d+([.,]\d)?"
                  required={!form.eventId}
                  placeholder={form.eventId ? "Ceux de la prestation" : ""}
                />
              </div>
            )}
          </div>
          <p className="small">
            {km ? `${kmLabel(km)} aller-retour · ` : "Km fixés par la trésorerie · "}
            Montant : <strong>{tripAmount === null ? "—" : euros(tripAmount)}</strong>
          </p>
        </>
      ) : (
        <div className="entry-form-row">
          <div>
            <label htmlFor="cf-label">Nature du frais</label>
            <input
              id="cf-label"
              value={form.label}
              onChange={set("label")}
              required
              maxLength={120}
              placeholder="Péage, parking…"
            />
          </div>
          <div>
            <label htmlFor="cf-amount">Montant (€)</label>
            <input
              id="cf-amount"
              value={form.amount}
              onChange={set("amount")}
              required
              inputMode="decimal"
              pattern="\d+([.,]\d{1,2})?"
            />
          </div>
        </div>
      )}
      {forMember && form.kind === "trajet" && (
        <>
          <label htmlFor="cf-title">Objet du trajet</label>
          <input id="cf-title" value={form.label} onChange={set("label")} maxLength={120} placeholder="Trajet chez le luthier…" />
        </>
      )}
      <label htmlFor="cf-notes">Précisions (facultatif)</label>
      <input id="cf-notes" value={form.notes} onChange={set("notes")} maxLength={500} placeholder="Avec qui, d'où…" />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost btn-small" onClick={onCancel}>
          Annuler
        </button>
        <button type="submit" className="btn btn-primary btn-small" disabled={busy}>
          {claim ? "Enregistrer" : forMember ? "Établir la demande" : "Envoyer la demande"}
        </button>
      </div>
    </form>
  );
};
