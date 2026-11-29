import {
  faBan,
  faCircleCheck,
  faCircleXmark,
  faEnvelope,
  faTrash,
} from "@fortawesome/free-solid-svg-icons";
import { faFacebook, faInstagram, faYoutube } from "@fortawesome/free-brands-svg-icons";

/**
 * Icônes Font Awesome Free (licence CC BY 4.0, https://fontawesome.com/license/free)
 * intégrées au site en SVG : aucun script tiers, seules les icônes utilisées sont embarquées.
 */
const ICONS = {
  ban: faBan,
  "circle-check": faCircleCheck,
  "circle-xmark": faCircleXmark,
  envelope: faEnvelope,
  trash: faTrash,
  facebook: faFacebook,
  instagram: faInstagram,
  youtube: faYoutube,
};

// Décorative par défaut : le libellé est porté par le bouton ou le lien parent
export const Icon = ({ name, style, className = "" }) => {
  const [width, height, , , path] = ICONS[name].icon;
  return (
    <svg
      className={`icon ${className}`}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      focusable="false"
      style={{ height: "1em", width: `${width / height}em`, verticalAlign: "-0.125em", overflow: "visible", ...style }}
    >
      <path fill="currentColor" d={Array.isArray(path) ? path.join(" ") : path} />
    </svg>
  );
};
