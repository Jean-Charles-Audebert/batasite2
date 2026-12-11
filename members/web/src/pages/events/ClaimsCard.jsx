import { useCallback, useEffect, useState } from "react";
import { claimsApi } from "../../lib/api";
import { euros } from "../treasury/money";
import { ClaimForm } from "./ClaimForm";
import { ClaimItem } from "./ClaimItem";

/**
 * Défraiements d'une prestation, à partir de son jour : chaque présent demande le remboursement de ses trajets et
 * frais, justificatifs à l'appui ; la trésorerie et le bureau voient toutes les demandes et leur total.
 */
export const ClaimsCard = ({ event, member, seesAll, canClaim, canDecide }) => {
  const [data, setData] = useState(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(
    () =>
      claimsApi
        .list({ evenement: event.id })
        .then(setData)
        .catch((err) => setError(err.message)),
    [event.id],
  );
  useEffect(() => {
    load();
  }, [load]);

  if (!data) return error ? <p className="form-error">{error}</p> : null;
  const total = data.claims.reduce((sum, c) => sum + (c.status === "refusee" ? 0 : c.amount || 0), 0);

  return (
    <section className="card claims-card">
      <div className="card-head">
        <h2>Défraiements</h2>
        {data.claims.length > 0 && <strong>{euros(total)}</strong>}
      </div>
      {!data.claims.length && (
        <p className="muted small">
          {seesAll
            ? "Aucune demande pour cette prestation."
            : "Vous avez fait un trajet ou payé un frais pour cette prestation ?"}
        </p>
      )}
      <ul className="claims-list">
        {data.claims.map((c) => (
          <ClaimItem
            key={c.id}
            claim={c}
            mine={c.member.id === member.id}
            statuses={data.statuses}
            vehicleTypes={data.vehicleTypes}
            showMember={seesAll}
            canDecide={canDecide}
            onChanged={load}
          />
        ))}
      </ul>
      {!canClaim ? null : adding ? (
        <ClaimForm
          eventId={event.id}
          tripKm={event.tripKm}
          vehicleTypes={data.vehicleTypes}
          onCancel={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            load();
          }}
        />
      ) : (
        <button type="button" className="btn btn-secondary btn-small" onClick={() => setAdding(true)}>
          + Demander un défraiement
        </button>
      )}
    </section>
  );
};
