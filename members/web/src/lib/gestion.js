// Accès à l'espace de gestion : l'un de ces droits suffit (l'API vérifie aussi chaque espace)
export const GESTION_PERMISSIONS = [
  "members.read_private",
  "dues.manage",
  "roles.manage",
  "seasons.manage",
  "instruments.read",
  "costumes.read",
  "costumes.manage",
  "treasury.read",
  "tour.read",
];

// Espaces rangés sous Gestion, bien qu'à leur propre adresse : l'onglet Gestion reste actif
const GESTION_PATHS = ["/gestion", "/instruments", "/reparations", "/lumieres", "/costumes"];

export const inGestion = (pathname) => GESTION_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
