/**
 * Jeu de démo des costumes : trois collections fictives (dont une retirée), leurs pièces par variante
 * un stock par taille (taille unique pour les accessoires) et la tenue « Rouge et noir » attribuée à la plupart
 * des membres ; les photos sont des dessins simples générés (jamais de vraies photos).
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
      const stock = SIZES.map((size, i) => [
        size,
        Math.max(0, Math.round(SPREAD[i] * factor * (0.6 + rand() * 0.6)) - (retired ? 2 : 0)),
      ]);
      const sizes = part === "accessoire" ? [["UNIQUE", stock.reduce((sum, [, q]) => sum + q, 0)]] : stock;
      for (const [size, quantity] of sizes) {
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

/**
 * Tenue « Rouge et noir » de la saison pour ~80 % des membres actifs (dont « Membre »), dans la taille de leur profil
 * si elle reste en stock ; deux membres n'ont pas rendu celle de la saison passée.
 */
const seedAssignments = async (db, rand) => {
  const { rows: seasons } = await db.query("SELECT id, is_current FROM seasons ORDER BY start_date");
  const current = seasons.find((s) => s.is_current).id;
  const previous = seasons.find((s) => !s.is_current).id;
  const { rows: pieces } = await db.query(
    `SELECT p.id, p.part, p.variant, s.size, s.quantity FROM costume_pieces p
       JOIN costume_collections c ON c.id = p.collection_id JOIN costume_stock s ON s.piece_id = p.id
      WHERE c.name = 'Rouge et noir'`,
  );
  const left = new Map(pieces.map((p) => [`${p.id}:${p.size}`, p.quantity]));
  const { rows: users } = await db.query(
    "SELECT id, demo_persona, costume_top_size, costume_bottom_size FROM users WHERE status = 'actif' ORDER BY id",
  );
  let count = 0;
  for (const [i, u] of users.entries()) {
    if (u.demo_persona !== "membre" && rand() > 0.8) continue;
    const variant = rand() < 0.6 ? "Filles" : "Garçons";
    const season = i % 29 === 3 ? previous : current;
    const wanted = { haut: u.costume_top_size, bas: u.costume_bottom_size, accessoire: "UNIQUE" };
    for (const p of pieces.filter((x) => (!x.variant || x.variant === variant) && x.size === wanted[x.part])) {
      const key = `${p.id}:${p.size}`;
      if (!left.get(key)) continue;
      left.set(key, left.get(key) - 1);
      await db.query(
        "INSERT INTO costume_assignments (piece_id, size, user_id, season_id, assigned_on) VALUES ($1, $2, $3, $4, $5)",
        [p.id, p.size, u.id, season, season === current ? "2026-10-05" : "2025-10-06"],
      );
      count += 1;
    }
  }
  return count;
};

// Prêts en cours : à une troupe extérieure pour le Carnaval, et à un membre, en retard
const LOANS = [
  {
    name: "Compagnie des Échasses de Ville-Exemple",
    persona: null,
    event: "Carnaval de Ville-Exemple",
    reason: "Défilé commun au Carnaval",
    lent: -3,
    items: [
      ["Tunique", "M", 3],
      ["Tunique", "L", 2],
      ["Coiffe", "UNIQUE", 5],
    ],
  },
  {
    name: null,
    persona: "bureau",
    event: null,
    reason: "Séance photo pour l'affiche de la saison",
    lent: -20,
    due: -6,
    items: [
      ["Sarouel", "M", 1],
      ["Tunique", "M", 1],
    ],
  },
];

const seedLoans = async (db) => {
  for (const loan of LOANS) {
    const { rows: event } = await db.query("SELECT id, starts_at::date - CURRENT_DATE AS days FROM events WHERE title = $1", [
      loan.event,
    ]);
    const { rows: user } = await db.query("SELECT id FROM users WHERE demo_persona = $1", [loan.persona]);
    const due = loan.due ?? (event[0] ? event[0].days + 3 : 14);
    const { rows } = await db.query(
      `INSERT INTO costume_loans (borrower_user_id, borrower_name, event_id, reason, lent_on, due_on)
       VALUES ($1, $2, $3, $4, CURRENT_DATE + $5::int, CURRENT_DATE + $6::int) RETURNING id`,
      [user[0]?.id || null, loan.name, event[0]?.id || null, loan.reason, loan.lent, due],
    );
    for (const [piece, size, quantity] of loan.items) {
      await db.query(
        `INSERT INTO costume_loan_items (loan_id, piece_id, size, quantity)
         SELECT $1, p.id, $3, $4 FROM costume_pieces p JOIN costume_collections c ON c.id = p.collection_id
          WHERE c.name = 'Carnaval' AND p.name = $2`,
        [rows[0].id, piece, size, quantity],
      );
    }
  }
  return LOANS.length;
};

// Costume des prestations : [titre, collection du haut, collection du bas] (les autres gardent un costume en clair)
const EVENT_COSTUMES = [
  ["Carnaval de Ville-Exemple", "Carnaval", "Rouge et noir"],
  ["Inauguration de la médiathèque", "Rouge et noir", "Rouge et noir"],
];

const seedEventCostumes = async (db) => {
  for (const [title, top, bottom] of EVENT_COSTUMES) {
    await db.query(
      `UPDATE events SET costume_top_collection_id = (SELECT id FROM costume_collections WHERE name = $2),
              costume_bottom_collection_id = (SELECT id FROM costume_collections WHERE name = $3)
        WHERE title = $1`,
      [title, top, bottom],
    );
  }
};

module.exports = { seedCostumes, seedAssignments, seedLoans, seedEventCostumes, svgCostume };
