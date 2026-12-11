/**
 * Jeu de démo des costumes : trois collections fictives (dont une retirée), leurs pièces par variante
 * et un stock par taille ; les photos sont des dessins simples générés (jamais de vraies photos).
 */
const SIZES = ["XS", "S", "M", "L", "XL", "XXL"];
const SPREAD = [2, 5, 9, 9, 5, 2]; // répartition habituelle des tailles, à multiplier

// [nom, description, retirée, couleurs du dessin [haut, bas, accessoire], pièces [nom, partie, variante, multiplicateur]]
const COLLECTIONS = [
  [
    "Rouge et noir",
    "La tenue des prestations depuis 2024 : bustier ou chemise rouge, jupe ou pantalon noir, foulard.",
    false,
    ["#c8282d", "#1b1b1b", "#f2b544"],
    [
      ["Bustier", "haut", "Filles", 1],
      ["Jupe", "bas", "Filles", 1],
      ["Chemise", "haut", "Garçons", 1],
      ["Pantalon", "bas", "Garçons", 1],
      ["Foulard", "accessoire", null, 2],
    ],
  ],
  [
    "Carnaval",
    "Pour les défilés : tunique à franges, sarouel et coiffe à plumes.",
    false,
    ["#2f7d6d", "#f2b544", "#8e44ad"],
    [
      ["Tunique", "haut", null, 2],
      ["Sarouel", "bas", null, 2],
      ["Coiffe", "accessoire", null, 1],
    ],
  ],
  [
    "Blanc historique",
    "La première tenue de l'association, gardée pour l'historique.",
    true,
    ["#f5f1ea", "#3b5ba5", "#c8282d"],
    [
      ["T-shirt", "haut", null, 1],
      ["Pantacourt", "bas", null, 1],
    ],
  ],
];

const svgCostume = ([
  top,
  bottom,
  accent,
]) => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#efe9e1"/>
  <path d="M176 96 L216 76 Q256 104 296 76 L336 96 L400 160 L364 196 L336 172 L336 276 L176 276 L176 172 L148 196 L112 160Z" fill="${top}" stroke="#00000022" stroke-width="4"/>
  <path d="M226 82 Q256 120 286 82 L300 112 L256 150 L212 112Z" fill="${accent}"/>
  <path d="M180 276 L332 276 L360 456 L276 456 L256 330 L236 456 L152 456Z" fill="${bottom}" stroke="#00000022" stroke-width="4"/>
</svg>`;

// Crée les collections ; retourne [{ id, colors }] pour les photos (générées après le vidage du dossier d'images)
const seedCostumes = async (db, rand) => {
  const created = [];
  for (const [name, description, retired, colors, pieces] of COLLECTIONS) {
    const { rows } = await db.query(
      "INSERT INTO costume_collections (name, description, retired) VALUES ($1, $2, $3) RETURNING id",
      [name, description, retired],
    );
    for (const [pieceName, part, variant, factor] of pieces) {
      const { rows: piece } = await db.query(
        "INSERT INTO costume_pieces (collection_id, name, part, variant) VALUES ($1, $2, $3, $4) RETURNING id",
        [rows[0].id, pieceName, part, variant],
      );
      for (const [i, size] of SIZES.entries()) {
        const quantity = Math.max(0, Math.round(SPREAD[i] * factor * (0.6 + rand() * 0.6)) - (retired ? 2 : 0));
        if (quantity)
          await db.query("INSERT INTO costume_stock (piece_id, size, quantity) VALUES ($1, $2, $3)", [
            piece[0].id,
            size,
            quantity,
          ]);
      }
    }
    created.push({ id: rows[0].id, colors });
  }
  return created;
};

module.exports = { seedCostumes, svgCostume };
