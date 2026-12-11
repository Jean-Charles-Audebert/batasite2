import { useState } from "react";
import { treasuryApi } from "../../lib/api";

const decimal = (text) => Number(String(text).replace(",", "."));

// Saisie d'un véhicule : libellé, barème au km, personnes à bord au minimum (covoiturage)
const VehicleForm = ({ vehicle, onCancel, onSave }) => {
  const key = vehicle?.id ?? "new";
  const [form, setForm] = useState({
    label: vehicle?.label || "",
    ratePerKm: vehicle ? String(vehicle.ratePerKm).replace(".", ",") : "",
    minPassengers: vehicle?.minPassengers ? String(vehicle.minPassengers) : "",
  });
  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    const ok = await onSave({
      label: form.label,
      ratePerKm: decimal(form.ratePerKm),
      minPassengers: form.minPassengers ? Number(form.minPassengers) : null,
    });
    if (ok) onCancel();
  };
  return (
    <form onSubmit={submit} className="account-form">
      <label htmlFor={`vf-label-${key}`}>Véhicule</label>
      <input
        id={`vf-label-${key}`}
        value={form.label}
        onChange={set("label")}
        required
        maxLength={80}
        placeholder="Voiture, camion…"
      />
      <div className="entry-form-row">
        <div>
          <label htmlFor={`vf-rate-${key}`}>€ par km</label>
          <input
            id={`vf-rate-${key}`}
            value={form.ratePerKm}
            onChange={set("ratePerKm")}
            required
            inputMode="decimal"
            pattern="\d+([.,]\d{1,3})?"
          />
        </div>
        <div>
          <label htmlFor={`vf-min-${key}`}>À bord au moins</label>
          <input
            id={`vf-min-${key}`}
            type="number"
            min={1}
            max={9}
            value={form.minPassengers}
            onChange={set("minPassengers")}
            placeholder="—"
          />
        </div>
      </div>
      <div className="form-actions">
        <button type="button" className="btn btn-ghost btn-small" onClick={onCancel}>
          Annuler
        </button>
        <button type="submit" className="btn btn-primary btn-small">
          Enregistrer
        </button>
      </div>
    </form>
  );
};

/**
 * Barème kilométrique des défraiements, par type de véhicule. Un changement vaut pour les demandes suivantes :
 * chaque demande garde le barème du jour où elle a été faite.
 */
export const VehicleSettings = ({ vehicles, canManage, run }) => {
  const [editing, setEditing] = useState(null); // id du véhicule, « new » ou null
  const save = (id) => (data) => run(() => treasuryApi.saveVehicle(id, data));

  return (
    <div className="card">
      <h2>Barème kilométrique</h2>
      <p className="muted small">
        Pour les défraiements des trajets des prestations ; chaque demande garde le barème de son jour.
      </p>
      <ul className="reference-list">
        {vehicles.map((v) =>
          editing === v.id ? (
            <li key={v.id}>
              <VehicleForm vehicle={v} onCancel={() => setEditing(null)} onSave={save(v.id)} />
            </li>
          ) : (
            <li key={v.id} className={`reference-row ${v.archived ? "is-archived" : ""}`}>
              <span>
                {v.label}{" "}
                <span className="muted small">
                  {String(v.ratePerKm).replace(".", ",")} €/km
                  {v.minPassengers && ` · ${v.minPassengers} à bord au moins`}
                  {v.archived && " · archivé"}
                </span>
              </span>
              {canManage && (
                <span className="row-actions">
                  <button type="button" className="btn btn-ghost btn-small" onClick={() => setEditing(v.id)}>
                    Modifier
                  </button>
                  <button type="button" className="btn btn-ghost btn-small" onClick={() => save(v.id)({ archived: !v.archived })}>
                    {v.archived ? "Réactiver" : "Archiver"}
                  </button>
                </span>
              )}
            </li>
          ),
        )}
      </ul>
      {canManage &&
        (editing === "new" ? (
          <VehicleForm onCancel={() => setEditing(null)} onSave={save(null)} />
        ) : (
          <button type="button" className="btn btn-secondary btn-small" onClick={() => setEditing("new")}>
            + Ajouter un véhicule
          </button>
        ))}
    </div>
  );
};
