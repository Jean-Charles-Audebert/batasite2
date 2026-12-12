import { ensureSession } from "../lib/api";

/**
 * Lien vers un fichier de l'API (PDF, justificatif, export CSV). Ouvert directement, il ne passe pas par le
 * renouvellement automatique de la session : après un quart d'heure sans appel, il renverrait « Connexion requise ».
 * On renouvelle donc la session d'abord. L'onglet est ouvert tout de suite (sinon le navigateur le bloque après
 * l'attente) puis dirigé vers le fichier ; `download` télécharge sans quitter la page.
 */
export const FileLink = ({ href, download = false, newTab = !download, children, ...props }) => {
  const open = async (e) => {
    e.preventDefault();
    const tab = newTab ? window.open("", "_blank") : null;
    await ensureSession();
    if (tab) tab.location.href = href;
    else if (download) Object.assign(document.createElement("a"), { href, download: "" }).click();
    else window.location.assign(href);
  };
  return (
    <a href={href} onClick={open} {...props}>
      {children}
    </a>
  );
};
