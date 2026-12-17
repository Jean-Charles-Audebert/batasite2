/**
 * Jeu de démo des costumes, proche de la réalité. Le stock ne connaît pas les pupitres : chaque année depuis 2020,
 * une collection avec ses emplacements fixes, femme (haut, bas, tunique) et homme (haut, bas), soit une vingtaine
 * de costumes complets ; à côté, des tenues communes (tenue noire, t-shirt des 25 ans). Chaque saison, la dotation
 * habille chaque pupitre, femmes et hommes, avec des pièces de plusieurs collections ; chacun reçoit celles de son
 * pupitre dans sa taille. Les photos sont des dessins simples générés (jamais de vraies photos).
 */
const { PUPITRE_KEYS } = require("../lib/pupitres");
const SIZES = ["XS", "S", "M", "L", "XL", "XXL"];
const SPREAD = [1, 3, 5, 5, 3, 1]; // répartition habituelle des tailles

const FIRST_YEAR = 2020;
const LAST_YEAR = 2026;
// Pièces de chaque collection annuelle : [coupe, partie, quantité]
const YEAR_PIECES = [
  ["femme", "haut", 8],
  ["femme", "bas", 8],
  ["femme", "tunique", 5],
  ["homme", "haut", 7],
  ["homme", "bas", 7],
];

// Couleurs du dessin de chaque année [haut, bas, accent]
const YEAR_COLORS = [
  ["#c8282d", "#1b1b1b", "#f2b544"],
  ["#2f7d6d", "#1b1b1b", "#f2b544"],
  ["#1d4ed8", "#f5f1ea", "#c8282d"],
  ["#8e44ad", "#1b1b1b", "#f2b544"],
  ["#f2b544", "#c8282d", "#1b1b1b"],
  ["#c8282d", "#f5f1ea", "#1b1b1b"],
  ["#1b1b1b", "#c8282d", "#f2b544"],
];

// Tenues communes : [collection, description, couleurs, pièces [coupe, partie, quantité]]
const COMMON = [
  [
    "Tenue noire",
    "T-shirt noir et pantalon portefeuille, pour les répétitions et les sorties simples.",
    ["#1b1b1b", "#1b1b1b", "#c8282d"],
    [
      ["femme", "haut", 30],
      ["femme", "bas", 20],
      ["homme", "haut", 25],
      ["homme", "bas", 18],
    ],
  ],
  [
    "T-shirt des 25 ans",
    "T-shirt rouge de l'anniversaire, à porter avec le bas de la tenue noire.",
    ["#c8282d", "#1b1b1b", "#f2b544"],
    [
      ["femme", "haut", 25],
      ["homme", "haut", 20],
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

// Taille tirée selon la répartition habituelle
const pickSize = (rand) => {
  let n = rand() * SPREAD.reduce((a, b) => a + b, 0);
  return SIZES.find((_, i) => (n -= SPREAD[i]) < 0) || "M";
};

const addPiece = async (db, collectionId, cut, part, stock) => {
  const { rows } = await db.query("INSERT INTO costume_pieces (collection_id, cut, part) VALUES ($1, $2, $3) RETURNING id", [
    collectionId,
    cut,
    part,
  ]);
  for (const [size, quantity] of stock) {
    await db.query("INSERT INTO costume_stock (piece_id, size, quantity) VALUES ($1, $2, $3)", [rows[0].id, size, quantity]);
  }
};

const countBySize = (sizes) => [...sizes.reduce((m, s) => m.set(s, (m.get(s) || 0) + 1), new Map())];
const randomStock = (rand, total) => countBySize(Array.from({ length: total }, () => pickSize(rand)));

// Crée les collections ; retourne [{ id, colors }] pour les photos (générées après le vidage du dossier d'images)
const seedCostumes = async (db, rand) => {
  const created = [];
  for (let year = FIRST_YEAR; year <= LAST_YEAR; year += 1) {
    const { rows } = await db.query("INSERT INTO costume_collections (name, description) VALUES ($1, $2) RETURNING id", [
      `Costume ${year}`,
      `Pièces créées en ${year} : hauts, bas et tuniques, coupes femme et homme.`,
    ]);
    for (const [cut, part, total] of YEAR_PIECES) await addPiece(db, rows[0].id, cut, part, randomStock(rand, total));
    created.push({ id: rows[0].id, colors: YEAR_COLORS[year - FIRST_YEAR] });
  }
  for (const [name, description, colors, pieces] of COMMON) {
    const { rows } = await db.query("INSERT INTO costume_collections (name, description) VALUES ($1, $2) RETURNING id", [
      name,
      description,
    ]);
    for (const [cut, part, total] of pieces) await addPiece(db, rows[0].id, cut, part, randomStock(rand, total));
    created.push({ id: rows[0].id, colors });
  }
  return created;
};

/**
 * Dotations des deux saisons de la démo : pour chaque pupitre de l'organisation, femmes et hommes, un haut et un bas
 * (ou une tunique) de collections différentes ; chaque pièce désignée par sa collection (années passées en nombre,
 * ou tenue commune). Les pupitres reprennent ces modèles à tour de rôle.
 */
const OUTFIT_PATTERNS = [
  [{ top: 0, bottom: 1 }, { top: 0, bottom: 0 }],
  [{ top: 0, bottom: 1 }, { top: 0, bottom: 0 }],
  [{ single: 0 }, { top: 0, bottom: 2 }],
  [{ top: 0, bottom: "Tenue noire" }, { top: 1, bottom: "Tenue noire" }],
  [{ top: 1, bottom: 0 }, { top: 1, bottom: 1 }],
];

const outfitsOf = (year) => {
  const name = (slot) => (typeof slot === "number" ? `Costume ${year - slot}` : slot);
  const named = (slots) => Object.fromEntries(Object.entries(slots).map(([k, v]) => [k, name(v)]));
  return PUPITRE_KEYS.flatMap((pupitre, i) => {
    const [femme, homme] = OUTFIT_PATTERNS[i % OUTFIT_PATTERNS.length];
    return [
      [pupitre, "femme", named(femme)],
      [pupitre, "homme", named(homme)],
    ];
  });
};

const SLOT = { top: ["top_piece_id", "haut"], bottom: ["bottom_piece_id", "bas"], single: ["single_piece_id", "tunique"] };

const seedOutfits = async (db) => {
  const { rows: seasons } = await db.query("SELECT id, label FROM seasons");
  for (const season of seasons) {
    const year = Number(season.label.slice(0, 4));
    for (const [pupitre, cut, slots] of outfitsOf(year)) {
      const ids = {};
      for (const [slot, collection] of Object.entries(slots)) {
        const [column, part] = SLOT[slot];
        const { rows } = await db.query(
          `SELECT p.id FROM costume_pieces p JOIN costume_collections c ON c.id = p.collection_id
            WHERE c.name = $1 AND p.part = $2 AND p.cut = $3`,
          [collection, part, cut],
        );
        ids[column] = rows[0].id;
      }
      await db.query(
        `INSERT INTO costume_outfits (season_id, pupitre, cut, top_piece_id, bottom_piece_id, single_piece_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [season.id, pupitre, cut, ids.top_piece_id || null, ids.bottom_piece_id || null, ids.single_piece_id || null],
      );
    }
  }
};

/**
 * Coupe des membres (six sur dix en coupe femme ; trois sans coupe, à compléter), puis costume de la saison pour
 * ~80 % des membres actifs (dont « Membre ») : les pièces de la dotation de leur pupitre, dans leur taille si elle
 * reste en stock, sinon la plus proche ; deux membres n'ont pas rendu celui de la saison passée.
 */
const seedAssignments = async (db, rand) => {
  await seedOutfits(db);
  const { rows: active } = await db.query("SELECT id, demo_persona FROM users WHERE status = 'actif' ORDER BY id");
  for (const [i, u] of active.entries()) {
    const cut = u.demo_persona === "membre" || rand() < 0.6 ? "femme" : "homme";
    await db.query("UPDATE users SET costume_cut = $2 WHERE id = $1", [u.id, i % 23 === 7 ? null : cut]);
  }
  const { rows: seasons } = await db.query("SELECT id, is_current FROM seasons ORDER BY start_date");
  const current = seasons.find((s) => s.is_current).id;
  const previous = seasons.find((s) => !s.is_current).id;
  const { rows: users } = await db.query(
    `SELECT * FROM (
       SELECT u.id, u.demo_persona, u.costume_top_size, u.costume_bottom_size, u.costume_cut,
              coalesce((SELECT i.pupitre FROM instrument_assignments a JOIN instruments i ON i.id = a.instrument_id
                         WHERE a.user_id = u.id AND a.end_date IS NULL AND a.is_primary LIMIT 1), u.pupitre) AS pupitre
         FROM users u WHERE u.status = 'actif') m
      WHERE pupitre IS NOT NULL AND costume_cut IS NOT NULL ORDER BY id`,
  );
  const { rows: stock } = await db.query("SELECT piece_id, size, quantity FROM costume_stock");
  const left = new Map(stock.map((s) => [`${s.piece_id}:${s.size}`, s.quantity]));
  let count = 0;
  for (const [i, u] of users.entries()) {
    if (u.demo_persona !== "membre" && rand() > 0.8) continue;
    const season = i % 29 === 3 ? previous : current;
    const { rows: outfit } = await db.query(
      `SELECT p.id, p.part FROM costume_outfits o
         JOIN costume_pieces p ON p.id IN (o.top_piece_id, o.bottom_piece_id, o.single_piece_id)
        WHERE o.season_id = $1 AND o.pupitre = $2 AND o.cut = $3`,
      [season, u.pupitre, u.costume_cut],
    );
    for (const piece of outfit) {
      // Sa taille si elle reste en stock, sinon la plus proche disponible
      const wanted = piece.part === "bas" ? u.costume_bottom_size : u.costume_top_size;
      const gap = (size) => Math.abs(SIZES.indexOf(size) - SIZES.indexOf(wanted ?? "M"));
      const size = SIZES.filter((s) => left.get(`${piece.id}:${s}`) > 0).sort((a, b) => gap(a) - gap(b))[0];
      if (!size) continue;
      left.set(`${piece.id}:${size}`, left.get(`${piece.id}:${size}`) - 1);
      await db.query(
        "INSERT INTO costume_assignments (piece_id, size, user_id, season_id, assigned_on) VALUES ($1, $2, $3, $4, $5)",
        [piece.id, size, u.id, season, season === current ? "2026-10-05" : "2025-10-06"],
      );
      count += 1;
    }
  }
  return count;
};

// Prêts en cours : à une troupe extérieure pour le Carnaval, et à un membre, en retard ;
// pièces [collection, coupe, partie, taille, quantité]
const LOANS = [
  {
    name: "Compagnie des Échasses de Ville-Exemple",
    persona: null,
    event: "Carnaval de Ville-Exemple",
    reason: "Défilé commun au Carnaval",
    lent: -3,
    items: [
      ["Tenue noire", "femme", "haut", "M", 3],
      ["Tenue noire", "homme", "haut", "L", 2],
      ["Tenue noire", "femme", "bas", "M", 2],
    ],
  },
  {
    name: null,
    persona: "bureau",
    event: null,
    reason: "Séance photo pour l'affiche de la saison",
    lent: -20,
    due: -6,
    items: [["T-shirt des 25 ans", "homme", "haut", "M", 1]],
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
    for (const [collection, cut, part, size, quantity] of loan.items) {
      await db.query(
        `INSERT INTO costume_loan_items (loan_id, piece_id, size, quantity)
         SELECT $1, p.id, $2, $3 FROM costume_pieces p JOIN costume_collections c ON c.id = p.collection_id
          WHERE c.name = $4 AND p.cut = $5 AND p.part = $6`,
        [rows[0].id, size, quantity, collection, cut, part],
      );
    }
  }
  return LOANS.length;
};

// Costume des prestations : costume de pupitre pour ces deux-là (les autres gardent un costume en clair)
const PUPITRE_COSTUME_EVENTS = ["Carnaval de Ville-Exemple", "Inauguration de la médiathèque"];

const seedEventCostumes = (db) =>
  db.query("UPDATE events SET costume_pupitre = true, costume_top = NULL, costume_bottom = NULL WHERE title = ANY($1)", [
    PUPITRE_COSTUME_EVENTS,
  ]);

module.exports = { seedCostumes, seedAssignments, seedLoans, seedEventCostumes, svgCostume };
