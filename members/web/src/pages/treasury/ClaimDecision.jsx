import { useState } from "react";
import { claimsApi } from "../../lib/api";

/**
 * Décision de la trésorerie sur une demande de défraiement : fixer les km d'un trajet (ils priment sur ceux de la
 * prestation), valider (la dépense prévue est créée), refuser avec un motif, ou rouvrir une demande déjà traitée.
 */
export const ClaimDecision = ({ claim, onChanged }) => {
  const [refusing, setRefusing] = useState(false);
  const [km, setKm] = useState(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState(null);
  const run = async (action) => {
    setError(null);
    try {
      await action();
      setRefusing(false);
      setKm(null);
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="claim-decision">
      {km !== null && (
        <form
          className="inline-field"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => claimsApi.setKm(claim.id, Number(km.replace(",", "."))));
          }}
        >
          <label htmlFor={`km-${claim.id}`}>Km aller-retour</label>
          <input
            id={`km-${claim.id}`}
            value={km}
            onChange={(e) => setKm(e.target.value)}
            inputMode="decimal"
            pattern="\d+([.,]\d)?"
            required
          />
          <button type="submit" className="btn btn-primary btn-small">
            Fixer
          </button>
        </form>
      )}
      {claim.status === "demandee" && !refusing && km === null && (
        <div className="form-actions start">
          {claim.kind === "trajet" && (
            <button type="button" className="btn btn-ghost btn-small" onClick={() => setKm(String(claim.distanceKm ?? ""))}>
              {claim.distanceKm ? "Corriger les km" : "Fixer les km"}
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary btn-small"
            disabled={claim.amount === null}
            onClick={() => run(() => claimsApi.validate(claim.id))}
          >
            Valider
          </button>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setRefusing(true)}>
            Refuser
          </button>
        </div>
      )}
      {refusing && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(() => claimsApi.refuse(claim.id, note));
          }}
        >
          <label htmlFor={`refuse-${claim.id}`}>Motif du refus (le membre le verra)</label>
          <input id={`refuse-${claim.id}`} value={note} onChange={(e) => setNote(e.target.value)} required maxLength={500} />
          <div className="form-actions">
            <button type="button" className="btn btn-ghost btn-small" onClick={() => setRefusing(false)}>
              Annuler
            </button>
            <button type="submit" className="btn btn-primary btn-small">
              Refuser la demande
            </button>
          </div>
        </form>
      )}
      {claim.status !== "demandee" && (
        <button type="button" className="btn btn-ghost btn-small" onClick={() => run(() => claimsApi.reopen(claim.id))}>
          Rouvrir la demande
        </button>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
};
