import { useState } from "react";
import { claimsApi } from "../../lib/api";

/**
 * Décision de la trésorerie sur une demande de défraiement : valider (la dépense prévue est créée), refuser avec
 * un motif, ou rouvrir une demande déjà traitée.
 */
export const ClaimDecision = ({ claim, onChanged }) => {
  const [refusing, setRefusing] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState(null);
  const run = async (action) => {
    setError(null);
    try {
      await action();
      setRefusing(false);
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="claim-decision">
      {claim.status === "demandee" && !refusing && (
        <div className="form-actions start">
          <button type="button" className="btn btn-primary btn-small" onClick={() => run(() => claimsApi.validate(claim.id))}>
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
