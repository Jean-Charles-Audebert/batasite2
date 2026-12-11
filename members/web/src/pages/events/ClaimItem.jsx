import { useState } from "react";
import { claimsApi } from "../../lib/api";
import { Attachments } from "../treasury/Attachments";
import { ClaimDecision } from "../treasury/ClaimDecision";
import { euros } from "../treasury/money";
import { ClaimForm } from "./ClaimForm";

const STATUS_CHIPS = { demandee: "chip-todo", validee: "chip-free", refusee: "chip-off" };

// Détail d'un trajet : « 64 km (trésorerie) · 4 à bord · 0,25 €/km »
const tripDetails = (c) =>
  [
    c.distanceKm ? `${c.distanceKm} km${c.kmByTreasury ? " (trésorerie)" : ""}` : "km à fixer par la trésorerie",
    c.passengers && `${c.passengers} à bord`,
    `${String(c.ratePerKm).replace(".", ",")} €/km`,
  ]
    .filter(Boolean)
    .join(" · ");

/**
 * Une demande de défraiement : son auteur la modifie ou la retire tant qu'elle n'est pas traitée (celle que la
 * trésorerie a établie pour lui, il n'y joint que ses justificatifs) ; la trésorerie
 * (canDecide) la valide, la refuse ou la rouvre.
 */
export const ClaimItem = ({ claim, mine, statuses, vehicleTypes, showMember, showEvent, canDecide, onChanged }) => {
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
          tripKm={claim.kmByTreasury ? claim.distanceKm : claim.event?.tripKm}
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
          {showEvent && <span className="muted small"> · {claim.event?.title || "hors prestation"}</span>}
        </span>
        <span className="entry-amount">{claim.amount === null ? "—" : euros(claim.amount)}</span>
      </div>
      <p className="small">
        <span className={`chip ${STATUS_CHIPS[claim.status]}`}>{statuses.find((s) => s.key === claim.status)?.label}</span>
        {claim.kind === "trajet" && <span className="muted"> {tripDetails(claim)}</span>}
        {claim.notes && <span className="muted"> · {claim.notes}</span>}
      </p>
      {claim.status === "refusee" && claim.decisionNote && <p className="small">Motif : {claim.decisionNote}</p>}
      <Attachments files={claim.attachments} api={claimsApi.attachments(claim.id)} canManage={pending} onChanged={onChanged} />
      {claim.byTreasury && <p className="muted small">Établie par la trésorerie.</p>}
      {pending && !claim.byTreasury && (
        <div className="row-actions">
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setEditing(true)}>
            Modifier
          </button>
          <button type="button" className="btn btn-ghost btn-small" onClick={remove}>
            Retirer
          </button>
        </div>
      )}
      {canDecide && <ClaimDecision claim={claim} onChanged={onChanged} />}
    </li>
  );
};
