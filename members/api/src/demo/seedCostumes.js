/**
 * Jeu de démo des costumes, proche de la réalité : chaque année depuis 2020, un costume (haut et bas de pupitre)
 * par groupe de pupitres, différent pour les femmes et les hommes, soit 20 costumes complets par an ; à côté,
 * les tenues communes (pantalon portefeuille, t-shirts). Chaque saison, chacun reçoit un haut et un bas de son
 * pupitre pris dans le stock. Les photos sont des dessins simples générés (jamais de vraies photos).
 */
const SIZES = ["XS", "S", "M", "L", "XL", "XXL"];
const SPREAD = [1, 3, 5, 5, 3, 1]; // répartition habituelle des tailles

const FIRST_YEAR = 2020;
const LAST_YEAR = 2026;
// Groupes de pupitres habillés pareil, et costumes complets par variante et par an (20 en tout)
const GROUPS = [
  ["Basses", ["basse1", "basse2"]],
  ["Dobras", ["dobra"]],
  ["Caixas", ["caixa"]],
  ["Répiniques", ["repinique"]],
];
const GENDERS = ["Femmes", "Hommes"];
const PER_VARIANT = [3, 3, 2, 2, 3, 3, 2, 2];
const variantOf = (group, gender) => `${group} · ${gender}`;
const VARIANTS = GROUPS.flatMap(([group]) => GENDERS.map((gender) => variantOf(group, gender)));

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

const COMMON = "Tenues communes";
// [pièce, partie, quantité totale]
const COMMON_PIECES = [
  ["Pantalon portefeuille", "bas", 40],
  ["T-shirt noir", "haut", 60],
  ["T-shirt rouge 25 ans", "haut", 45],
  ["T-shirt rouge", "haut", 50],
  ["T-shirt blanc", "haut", 35],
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

const addPiece = async (db, collectionId, name, part, variant, stock) => {
  const { rows } = await db.query(
    "INSERT INTO costume_pieces (collection_id, name, part, variant) VALUES ($1, $2, $3, $4) RETURNING id",
    [collectionId, name, part, variant],
  );
  for (const [size, quantity] of stock) {
    await db.query("INSERT INTO costume_stock (piece_id, size, quantity) VALUES ($1, $2, $3)", [rows[0].id, size, quantity]);
  }
};

const countBySize = (sizes) => [...sizes.reduce((m, s) => m.set(s, (m.get(s) || 0) + 1), new Map())];

// Crée les collections ; retourne [{ id, colors }] pour les photos (générées après le vidage du dossier d'images)
const seedCostumes = async (db, rand) => {
  const created = [];
  for (let year = FIRST_YEAR; year <= LAST_YEAR; year += 1) {
    const { rows } = await db.query("INSERT INTO costume_collections (name, description) VALUES ($1, $2) RETURNING id", [
      `Costume ${year}`,
      `Haut et bas de pupitre de ${year} : un costume par pupitre, femmes et hommes, 20 costumes complets.`,
    ]);
    for (const [i, variant] of VARIANTS.entries()) {
      // Un costume complet : haut et bas de la même taille
      const stock = countBySize(Array.from({ length: PER_VARIANT[i] }, () => pickSize(rand)));
      await addPiece(db, rows[0].id, "Haut de pupitre", "haut", variant, stock);
      await addPiece(db, rows[0].id, "Bas de pupitre", "bas", variant, stock);
    }
    created.push({ id: rows[0].id, colors: YEAR_COLORS[year - FIRST_YEAR] });
  }
  const { rows } = await db.query("INSERT INTO costume_collections (name, description) VALUES ($1, $2) RETURNING id", [
    COMMON,
    "Pantalon portefeuille et t-shirts (noir, rouge, rouge des 25 ans, blanc), pour toutes et tous.",
  ]);
  for (const [name, part, total] of COMMON_PIECES) {
    await addPiece(db, rows[0].id, name, part, null, countBySize(Array.from({ length: total }, () => pickSize(rand))));
  }
  created.push({ id: rows[0].id, colors: ["#c8282d", "#1b1b1b", "#f5f1ea"] });
  return created;
};

/**
 * Costume de la saison pour ~80 % des membres actifs (dont « Membre ») : un haut et un bas de leur pupitre, pris
 * dans le stock du plus récent au plus ancien, dans la taille de leur profil ; deux membres n'ont pas rendu celui
 * de la saison passée.
 */
const seedAssignments = async (db, rand) => {
  const { rows: seasons } = await db.query("SELECT id, is_current FROM seasons ORDER BY start_date");
  const current = seasons.find((s) => s.is_current).id;
  const previous = seasons.find((s) => !s.is_current).id;
  const { rows: pieces } = await db.query(
    `SELECT p.id, p.part, p.variant, s.size, s.quantity FROM costume_pieces p
       JOIN costume_collections c ON c.id = p.collection_id JOIN costume_stock s ON s.piece_id = p.id
      WHERE c.name LIKE 'Costume %' ORDER BY c.name DESC`,
  );
  const left = new Map(pieces.map((p) => [`${p.id}:${p.size}`, p.quantity]));
  // Pupitre : celui de l'instrument principal, sinon celui du profil
  const { rows: users } = await db.query(
    `SELECT * FROM (
       SELECT u.id, u.demo_persona, u.costume_top_size, u.costume_bottom_size,
              coalesce((SELECT i.pupitre FROM instrument_assignments a JOIN instruments i ON i.id = a.instrument_id
                         WHERE a.user_id = u.id AND a.end_date IS NULL AND a.is_primary LIMIT 1), u.pupitre) AS pupitre
         FROM users u WHERE u.status = 'actif') m
      WHERE pupitre IS NOT NULL ORDER BY id`,
  );
  let count = 0;
  for (const [i, u] of users.entries()) {
    if (u.demo_persona !== "membre" && rand() > 0.8) continue;
    const group = GROUPS.find(([, keys]) => keys.includes(u.pupitre))[0];
    const variant = variantOf(group, rand() < 0.6 ? "Femmes" : "Hommes");
    const season = i % 29 === 3 ? previous : current;
    for (const [part, size] of [
      ["haut", u.costume_top_size],
      ["bas", u.costume_bottom_size],
    ]) {
      // Sa taille si elle reste en stock, sinon la plus proche disponible
      const free = pieces.filter((x) => x.part === part && x.variant === variant && left.get(`${x.id}:${x.size}`));
      const gap = (x) => Math.abs(SIZES.indexOf(x.size) - SIZES.indexOf(size ?? "M"));
      const p = free.sort((a, b) => gap(a) - gap(b))[0];
      if (!p) continue;
      left.set(`${p.id}:${p.size}`, left.get(`${p.id}:${p.size}`) - 1);
      await db.query(
        "INSERT INTO costume_assignments (piece_id, size, user_id, season_id, assigned_on) VALUES ($1, $2, $3, $4, $5)",
        [p.id, p.size, u.id, season, season === current ? "2026-10-05" : "2025-10-06"],
      );
      count += 1;
    }
  }
  return count;
};

// Prêts en cours : à une troupe extérieure pour le Carnaval, et à un membre, en retard ; [pièce, taille, quantité]
const LOANS = [
  {
    name: "Compagnie des Échasses de Ville-Exemple",
    persona: null,
    event: "Carnaval de Ville-Exemple",
    reason: "Défilé commun au Carnaval",
    lent: -3,
    items: [
      ["T-shirt rouge", "M", 3],
      ["T-shirt rouge", "L", 2],
      ["Pantalon portefeuille", "M", 2],
    ],
  },
  {
    name: null,
    persona: "bureau",
    event: null,
    reason: "Séance photo pour l'affiche de la saison",
    lent: -20,
    due: -6,
    items: [["T-shirt rouge 25 ans", "M", 1]],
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
          WHERE c.name = $5 AND p.name = $2`,
        [rows[0].id, piece, size, quantity, COMMON],
      );
    }
  }
  return LOANS.length;
};

// Costume des prestations : [titre, collection du haut, collection du bas] (les autres gardent un costume en clair)
const EVENT_COSTUMES = [
  ["Carnaval de Ville-Exemple", `Costume ${LAST_YEAR}`, `Costume ${LAST_YEAR}`],
  ["Inauguration de la médiathèque", COMMON, `Costume ${LAST_YEAR - 1}`],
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
