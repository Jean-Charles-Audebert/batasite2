import { useState } from "react";
import { useConsent } from "../hooks/useConsent";
import "./Consent.css";

/**
 * Bandeau discret (non bloquant) : n'empêche pas de naviguer.
 * Accepter et refuser sont aussi simples l'un que l'autre (recommandation CNIL).
 */
export const ConsentBanner = () => {
  const { decided, acceptYoutube, refuseYoutube } = useConsent();
  const [details, setDetails] = useState(false);

  if (decided) return null;

  return (
    <section className="consent-banner" role="region" aria-label="Gestion des cookies">
      <p className="consent-text">
        Ce site ne dépose aucun cookie publicitaire ni de mesure d'audience. Seules les vidéos YouTube
        peuvent déposer des traceurs : elles ne se chargent qu'avec votre accord.
        {details && (
          <span className="consent-details">
            {" "}
            En acceptant, les vidéos s'affichent directement (service YouTube, Google Ireland). En
            refusant, chaque vidéo reste lisible d'un clic. Vous pouvez changer d'avis à tout moment
            via le lien « Cookies » en bas de page. Les données du formulaire de contact servent
            uniquement à vous répondre.
          </span>
        )}
      </p>
      <div className="consent-actions">
        <button type="button" className="consent-link" onClick={() => setDetails(!details)} aria-expanded={details}>
          {details ? "Moins de détails" : "En savoir plus"}
        </button>
        <button type="button" className="consent-btn" onClick={refuseYoutube}>
          Refuser
        </button>
        <button type="button" className="consent-btn" onClick={acceptYoutube}>
          Accepter
        </button>
      </div>
    </section>
  );
};
