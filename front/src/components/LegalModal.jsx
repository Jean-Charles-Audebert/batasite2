import { useRef } from "react";
import { useDialog } from "../hooks/useDialog";
import { LEGAL } from "../config/legal";
import "./LegalModal.css";

const ExternalLink = ({ href, children }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

/**
 * Mentions légales et politique de confidentialité, dans une fenêtre accessible.
 */
export const LegalModal = ({ open, onClose, onManageCookies }) => {
  const contentRef = useRef(null);
  useDialog(open, onClose, contentRef);

  if (!open) return null;

  const email = LEGAL.contactEmail;

  return (
    <div className="legal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="legal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-title"
        ref={contentRef}
        tabIndex={-1}
      >
        <button type="button" className="legal-close" onClick={onClose} aria-label="Fermer les mentions légales">
          &times;
        </button>

        <h2 id="legal-title">Mentions légales et confidentialité</h2>

        <h3>Éditeur du site</h3>
        <p>
          {LEGAL.associationName}, {LEGAL.associationStatus}
          {LEGAL.rna && <>, RNA {LEGAL.rna}</>}
          <br />
          Siège social : {LEGAL.address}
          <br />
          Directeur ou directrice de la publication : {LEGAL.publicationDirector}
          <br />
          Contact : <a href={`mailto:${email}`}>{email}</a>
        </p>

        <h3>Hébergement</h3>
        <p>
          {LEGAL.host.name}, {LEGAL.host.address} (<ExternalLink href={LEGAL.host.website}>site</ExternalLink>).
          <br />
          Le site est distribué via {LEGAL.cdn.name}, {LEGAL.cdn.address} (
          <ExternalLink href={LEGAL.cdn.website}>site</ExternalLink>), qui assure sa protection et sa diffusion.
        </p>

        <h3>Données personnelles</h3>
        <p>
          <strong>Formulaire de contact.</strong> Les nom, adresse e-mail et message saisis servent uniquement à
          répondre à votre demande (base légale : votre consentement). Ils sont transmis par e-mail à l'association,
          ne sont ni vendus ni cédés, et sont conservés {LEGAL.contactRetention}.
        </p>
        <p>
          <strong>Cookies et traceurs.</strong> Le site ne dépose aucun cookie publicitaire ni de mesure d'audience.
          Les vidéos YouTube (Google Ireland Ltd.) ne sont chargées qu'avec votre accord ; elles peuvent alors déposer
          des traceurs. Votre choix est conservé 6 mois dans votre navigateur.{" "}
          <button type="button" className="legal-link" onClick={onManageCookies}>
            Modifier mon choix
          </button>
        </p>
        <p>
          <strong>Vos droits.</strong> Vous disposez d'un droit d'accès, de rectification, d'effacement, d'opposition
          et de limitation sur vos données. Pour les exercer, écrivez à <a href={`mailto:${email}`}>{email}</a>. Vous
          pouvez aussi saisir la CNIL (<ExternalLink href="https://www.cnil.fr/fr/plaintes">www.cnil.fr</ExternalLink>
          ).
        </p>

        <h3>Propriété intellectuelle</h3>
        <p>
          Les textes, photos, vidéos et visuels du site appartiennent à {LEGAL.associationName} ou à leurs auteurs.
          Toute reproduction sans autorisation est interdite. Icônes : Font Awesome Free (licence CC BY 4.0).
        </p>
      </div>
    </div>
  );
};
