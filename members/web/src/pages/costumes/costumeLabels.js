// Libellés des pièces : coupe (femme, homme, mixte) et partie (haut, bas, pièce unique)
export const CUT_LABELS = { femme: "Femme", homme: "Homme", mixte: "Mixte" };
export const PART_LABELS = { haut: "Haut", bas: "Bas", unique: "Pièce unique" };

// « Jupe (femme) » ; les pièces mixtes gardent leur nom seul
export const pieceLabel = (piece) => (piece.cut && piece.cut !== "mixte" ? `${piece.name} (${piece.cut})` : piece.name);

// Pièces d'une dotation, dans l'ordre : pièce unique, ou haut puis bas
export const outfitPieces = (outfit) => [outfit.single, outfit.top, outfit.bottom].filter(Boolean);
