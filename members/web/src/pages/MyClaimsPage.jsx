import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { claimsApi } from "../lib/api";
import { ClaimItem } from "./events/ClaimItem";
import { euros } from "./treasury/money";

/**
 * Mes défraiements : toutes mes demandes, faites sur une prestation ou établies pour moi par la trésorerie (hors
 * prestation compris), avec leur statut et le total à rembourser. Une demande en attente se modifie ou se retire
 * depuis ici ; on en fait une nouvelle depuis la fiche de la prestation jouée.
 */
export const MyClaimsPage = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(
    () =>
      claimsApi
        .list({ mien: true })
        .then(setData)
        .catch((err) => setError(err.message)),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  if (!data)
    return (
      <p className="muted" role="status">
        {error || "Chargement…"}
      </p>
    );
  const sum = (status) => data.claims.filter((c) => c.status === status).reduce((total, c) => total + (c.amount || 0), 0);

  return (
    <section>
      <Link to="/moi" className="back-link">
        ← Mon profil
      </Link>
      <h1>Mes défraiements</h1>
      <ul className="summary summary-2">
        <li>
          <div className="summary-card static">
            <strong>{euros(sum("demandee"))}</strong>
            <span>en attente</span>
          </div>
        </li>
        <li>
          <div className="summary-card static">
            <strong>{euros(sum("validee"))}</strong>
            <span>validés</span>
          </div>
        </li>
      </ul>
      {data.claims.length > 0 && (
        <ul className="claims-list card">
          {data.claims.map((c) => (
            <ClaimItem
              key={c.id}
              claim={c}
              mine
              statuses={data.statuses}
              vehicleTypes={data.vehicleTypes}
              showEvent
              onChanged={load}
            />
          ))}
        </ul>
      )}
      <p className="muted small">
        {data.claims.length ? "" : "Aucune demande pour l'instant. "}
        Une demande se fait depuis la fiche d'une prestation jouée, à partir de son jour ; la trésorerie peut aussi en établir
        une pour vous (achat ou trajet pour l'association).
      </p>
    </section>
  );
};
