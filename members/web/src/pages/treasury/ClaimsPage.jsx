import { useCallback, useEffect, useState } from "react";
import { claimsApi, treasuryApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { AdminBack } from "../admin/AdminBack";
import { ClaimForm } from "../events/ClaimForm";
import { ClaimItem } from "../events/ClaimItem";
import { TreasuryNav } from "./TreasuryNav";
import { euros } from "./money";

/**
 * Défraiements, toutes prestations confondues (et hors prestation) : la trésorerie fixe les km qui manquent,
 * valide ou refuse, et établit une demande pour un membre (trajet ou frais engagé pour l'association).
 */
export const ClaimsPage = () => {
  const { member, can } = useSession();
  const canDecide = can("treasury.manage");
  const [status, setStatus] = useState("demandee");
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null); // { members, prestations } quand on établit une demande
  const [error, setError] = useState(null);

  const load = useCallback(
    () =>
      claimsApi
        .list({ statut: status })
        .then(setData)
        .catch((err) => setError(err.message)),
    [status],
  );
  useEffect(() => {
    load();
  }, [load]);

  const open = () =>
    Promise.all([claimsApi.members(), treasuryApi.references()])
      .then(([m, refs]) => setForm({ members: m.members, prestations: refs.prestations }))
      .catch((err) => setError(err.message));

  if (!data)
    return (
      <p className="muted" role="status">
        {error || "Chargement…"}
      </p>
    );
  const waiting = data.claims.filter((c) => c.amount === null).length;
  const total = data.claims.reduce((sum, c) => sum + (c.amount || 0), 0);

  return (
    <section className="admin">
      <AdminBack />
      <h1>Trésorerie</h1>
      <TreasuryNav />
      <div className="filters">
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Statut">
          <option value="">Toutes les demandes</option>
          {data.statuses.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
        {data.claims.length > 0 && <strong>{euros(total)}</strong>}
      </div>
      {waiting > 0 && (
        <p className="small form-error">
          {waiting} trajet{waiting > 1 ? "s attendent" : " attend"} ses km : fixez-les (ou la distance de la prestation).
        </p>
      )}
      {canDecide &&
        (form ? (
          <div className="card">
            <h2>Demande pour un membre</h2>
            <ClaimForm
              members={form.members}
              prestations={form.prestations}
              vehicleTypes={data.vehicleTypes}
              onCancel={() => setForm(null)}
              onSaved={() => {
                setForm(null);
                load();
              }}
            />
          </div>
        ) : (
          <button type="button" className="btn btn-secondary btn-small" onClick={open}>
            + Demande pour un membre
          </button>
        ))}
      <div className="card">
        <ul className="claims-list">
          {data.claims.map((c) => (
            <ClaimItem
              key={c.id}
              claim={c}
              mine={c.member.id === member.id}
              statuses={data.statuses}
              vehicleTypes={data.vehicleTypes}
              showMember
              showEvent
              canDecide={canDecide}
              onChanged={load}
            />
          ))}
        </ul>
      </div>
      {!data.claims.length && <p className="muted">Aucune demande.</p>}
    </section>
  );
};
