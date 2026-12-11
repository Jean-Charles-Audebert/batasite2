import { useState } from "react";
import { claimsApi } from "../../lib/api";
import { euros } from "../treasury/money";

const decimal = (text) => Number(String(text).replace(",", "."));

/**
 * Demande de défraiement d'une prestation : un trajet (véhicule, kilomètres aller-retour, personnes à bord ;
 * le montant suit le barème) ou un frais (péage, parking…) au montant du ticket.
 */
export const ClaimForm = ({ eventId, claim, vehicleTypes, onCancel, onSaved }) => {
  const vehicles = vehicleTypes.filter((v) => !v.archived || v.id === claim?.vehicle?.id);
  const [form, setForm] = useState({
    kind: claim?.kind || "trajet",
    label: claim?.label || "",
    vehicleTypeId: String(claim?.vehicle?.id || vehicles[0]?.id || ""),
    distanceKm: claim?.distanceKm ? String(claim.distanceKm) : "",
    passengers: claim?.passengers ? String(claim.passengers) : "",
    amount: claim?.kind === "frais" ? String(claim.amount) : "",
    notes: claim?.notes || "",
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const vehicle = vehicles.find((v) => String(v.id) === form.vehicleTypeId);
  const tripAmount = vehicle && decimal(form.distanceKm) > 0 ? decimal(form.distanceKm) * vehicle.ratePerKm : null;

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
            distanceKm: decimal(form.distanceKm),
            ...(form.passengers && { passengers: Number(form.passengers) }),
          }
        : { ...common, amount: decimal(form.amount) };
    try {
      await onSaved(claim ? await claimsApi.update(claim.id, data) : await claimsApi.create({ ...data, eventId }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="claim-form">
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
              <label htmlFor="cf-km">Km aller-retour</label>
              <input
                id="cf-km"
                value={form.distanceKm}
                onChange={set("distanceKm")}
                required
                inputMode="decimal"
                pattern="\d+([.,]\d)?"
              />
            </div>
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
          </div>
          <p className="small">
            Montant : <strong>{tripAmount === null ? "—" : euros(Math.round(tripAmount * 100) / 100)}</strong>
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
          {claim ? "Enregistrer" : "Envoyer la demande"}
        </button>
      </div>
    </form>
  );
};
