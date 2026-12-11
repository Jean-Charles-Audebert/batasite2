import { useCallback, useEffect, useState } from "react";
import { claimsApi } from "../../lib/api";
import { Attachments } from "../treasury/Attachments";
import { euros } from "../treasury/money";
import { ClaimForm } from "./ClaimForm";

const STATUS_CHIPS = { demandee: "chip-todo", validee: "chip-free", refusee: "chip-off" };

// Détail d'un trajet : « 64 km · 4 à bord · 0,25 €/km »
const tripDetails = (c) =>
  [`${c.distanceKm} km`, c.passengers && `${c.passengers} à bord`, `${String(c.ratePerKm).replace(".", ",")} €/km`]
    .filter(Boolean)
    .join(" · ");

const Claim = ({ claim, mine, statuses, vehicleTypes, showMember, onChanged }) => {
  const [editing, setEditing] = useState(false);
  const pending = mine && claim.status === "demandee";
  const remove = async () => {
    if (!window.confirm(`Retirer la demande « ${claim.label} » ?`)) return;
    await claimsApi.remove(claim.id);
    onChanged();
  };

  if (editing)
    return (
      <li className="claim">
        <ClaimForm
          claim={claim}
          vehicleTypes={vehicleTypes}
          onCancel={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            onChanged();
          }}
        />
      </li>
    );
  return (
    <li className="claim">
      <div className="entry-head">
        <span>
          <strong>{claim.label}</strong>
          {showMember && <span className="muted small"> · {claim.member.name}</span>}
        </span>
        <span className="entry-amount">{euros(claim.amount)}</span>
      </div>
      <p className="small">
        <span className={`chip ${STATUS_CHIPS[claim.status]}`}>{statuses.find((s) => s.key === claim.status)?.label}</span>
        {claim.kind === "trajet" && <span className="muted"> {tripDetails(claim)}</span>}
        {claim.notes && <span className="muted"> · {claim.notes}</span>}
      </p>
      <Attachments files={claim.attachments} api={claimsApi.attachments(claim.id)} canManage={pending} onChanged={onChanged} />
      {pending && (
        <div className="row-actions">
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setEditing(true)}>
            Modifier
          </button>
          <button type="button" className="btn btn-ghost btn-small" onClick={remove}>
            Retirer
          </button>
        </div>
      )}
    </li>
  );
};

/**
 * Défraiements d'une prestation, à partir de son jour : chaque présent demande le remboursement de ses trajets et
 * frais, justificatifs à l'appui ; la trésorerie et le bureau voient toutes les demandes et leur total.
 */
export const ClaimsCard = ({ event, member, seesAll, canClaim }) => {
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
  const total = data.claims.reduce((sum, c) => sum + (c.status === "refusee" ? 0 : c.amount), 0);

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
          <Claim
            key={c.id}
            claim={c}
            mine={c.member.id === member.id}
            statuses={data.statuses}
            vehicleTypes={data.vehicleTypes}
            showMember={seesAll}
            onChanged={load}
          />
        ))}
      </ul>
      {!canClaim ? null : adding ? (
        <ClaimForm
          eventId={event.id}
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
