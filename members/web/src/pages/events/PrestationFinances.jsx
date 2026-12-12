import { useEffect, useState } from "react";
import { Link } from "react-router";
import { eventsApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { euros, withPlanned } from "../treasury/money";
import { DocumentLinks } from "../tour/DocumentLinks";

/**
 * Suivi financier d'une prestation, pour le Tour et la Trésorerie : devis, facture, recettes et dépenses en
 * trésorerie, défraiements à traiter ; chaque ligne mène à son écran.
 */
export const PrestationFinances = ({ eventId }) => {
  const { can } = useSession();
  const [finances, setFinances] = useState(null);

  useEffect(() => {
    eventsApi
      .finances(eventId)
      .then((d) => setFinances(d.finances))
      .catch(() => {});
  }, [eventId]);

  if (!finances) return null;
  const f = finances;
  const entries = `/gestion/tresorerie?exercice=${f.fiscalYear}&prestation=${eventId}`;

  return (
    <div className="card">
      <h2>Suivi financier</h2>
      <DocumentLinks quote={f.quote} invoice={f.invoice} />
      {!f.quote && !f.invoice && can("tour.manage") && (
        <p className="small">
          <Link to="/gestion/tour/devis">Faire un devis</Link>
        </p>
      )}
      {can("treasury.read") && (
        <>
          <div className="account-line">
            <span>Recettes</span>
            <span>{withPlanned(f.recettes)}</span>
          </div>
          <div className="account-line">
            <span>Dépenses</span>
            <span>{withPlanned(f.depenses)}</span>
          </div>
          <div className="account-line">
            <span>Solde{f.soldePrevu !== f.solde && ` (prévu : ${euros(f.soldePrevu)})`}</span>
            <strong className={f.solde < 0 ? "negative" : ""}>{euros(f.solde)}</strong>
          </div>
          {f.pendingClaims.count > 0 && (
            <p className="small">
              {`${f.pendingClaims.count} défraiement${f.pendingClaims.count > 1 ? "s" : ""} à traiter (${euros(f.pendingClaims.amount)})`}
            </p>
          )}
          <p className="small">
            <Link to={entries}>Écritures de la prestation</Link> ·{" "}
            <Link to={`/gestion/tresorerie/prestations?exercice=${f.fiscalYear}`}>Toutes les prestations</Link>
          </p>
        </>
      )}
    </div>
  );
};
