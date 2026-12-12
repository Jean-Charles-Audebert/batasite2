// Libellés des pièces : coupe (femme, homme) et partie (haut, bas, tunique)
export const CUT_LABELS = { femme: "Femme", homme: "Homme" };
export const PART_LABELS = { haut: "Haut", bas: "Bas", tunique: "Tunique" };

// Pièces d'une dotation, dans l'ordre : tunique, ou haut puis bas
export const outfitPieces = (outfit) => [outfit.single, outfit.top, outfit.bottom].filter(Boolean);
