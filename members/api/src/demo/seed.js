/**
 * Jeu de données de démonstration : membres FICTIFS (noms inventés), saisons, adhésions,
 * rôles et commissions. Efface puis recrée toutes les données de l'appli.
 *
 * Ne s'exécute que si DEMO_MODE=true (ou avec --force en développement local).
 * Utilisation : npm run seed:demo
 */
const { config } = require("../config");
const { pool, withTransaction } = require("../db/pool");
const { migrate } = require("../db/migrate");

// Générateur pseudo-aléatoire déterministe : la démo est identique à chaque réinitialisation
const makeRandom = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const rand = makeRandom(20262027);
const pick = (list) => list[Math.floor(rand() * list.length)];
const chance = (p) => rand() < p;

const FIRST_NAMES = [
  "Agathe", "Basile", "Capucine", "Dorian", "Éloïse", "Félix", "Garance", "Hugo", "Inès", "Jules",
  "Kenza", "Léon", "Maëlle", "Nino", "Oriane", "Paco", "Quitterie", "Rémi", "Salomé", "Timéo",
  "Ulysse", "Victoire", "Wassim", "Yanis", "Zélie", "Anouk", "Bastien", "Céleste", "Désiré", "Elsa",
  "Fanny", "Gaspard", "Héloïse", "Isidore", "Jade", "Lazare", "Margaux", "Noé", "Ophélie", "Pablo",
];
const LAST_NAMES = [
  "Abelard", "Brisemer", "Coudray", "Dulac", "Estagel", "Fontcaude", "Gravelines", "Hautbois",
  "Isambert", "Jolimont", "Kerbrat", "Lavergne", "Marsollier", "Noirval", "Orvillers", "Peyrolle",
  "Quémeneur", "Roussillac", "Saint-Aubry", "Tréguier", "Valmorel", "Wattrelot", "Ysambart", "Zabaleta",
];
// Surnoms inventés pour la démo
const NICKNAMES = [
  "Tamtam", "Bongo", "Zouk", "Gingembre", "Pétillant", "Ouragan", "Mangue", "Cacahuète", "Frisbee",
  "Paprika", "Tornade", "Kiwi", "Marmotte", "Cannelle", "Sardine", "Grenadine", "Rafale", "Pistache",
];
const SIZES = ["XS", "S", "M", "L", "XL", "XXL"];
const STREETS = ["rue des Embruns", "quai des Tambours", "allée du Rythme", "avenue de la Samba", "impasse du Carnaval"];

// Profils de démonstration (mêmes clés que demo/personas.js)
const PERSONA_MEMBERS = [
  { persona: "membre", first: "Camille", last: "Démo", nickname: null },
  { persona: "meneur", first: "Malo", last: "Démo", nickname: "Baguette", roles: ["meneur"] },
  { persona: "elu_instru", first: "Ilan", last: "Démo", nickname: "Clé de 12", roles: ["bureau"], commissions: [["instru", "elu"]] },
  { persona: "suppleant_instru", first: "Lou", last: "Démo", nickname: "Watt", commissions: [["instru", "suppleant"]] },
  { persona: "elu_tresorerie", first: "Tess", last: "Démo", nickname: null, roles: ["bureau"], commissions: [["tresorerie", "elu"]] },
  { persona: "bureau", first: "Bruno", last: "Démo", nickname: "Président", roles: ["bureau"], commissions: [["communication", "elu"]] },
  { persona: "admin_site", first: "Ada", last: "Démo", nickname: "Admin", roles: ["admin_site"] },
];

// Autres élus du bureau, et quelques suppléants hors bureau
const OTHER_COMMISSIONS = [
  { commissions: [["secretariat", "elu"]], roles: ["bureau"] },
  { commissions: [["tour", "elu"]], roles: ["bureau"] },
  { commissions: [["evenement", "elu"]], roles: ["bureau"] },
  { commissions: [["costume", "elu"]], roles: ["bureau"] },
  { commissions: [["costume", "suppleant"]] },
  { commissions: [["evenement", "suppleant"]] },
];

const TOTAL_MEMBERS = 60;

const isoDate = (d) => d.toISOString().slice(0, 10);

// Anniversaire tiré au hasard ; force un anniversaire dans les 7 prochains jours si demandé
const birthDate = (soon) => {
  const year = 1960 + Math.floor(rand() * 45);
  if (soon) {
    const d = new Date();
    d.setDate(d.getDate() + 1 + Math.floor(rand() * 5));
    return `${year}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  const month = 1 + Math.floor(rand() * 12);
  const day = 1 + Math.floor(rand() * 28);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};

const buildMembers = () => {
  const members = [];
  const usedNames = new Set();
  const uniqueName = (first, last) => {
    let f = first;
    let l = last;
    while (usedNames.has(`${f} ${l}`)) {
      f = pick(FIRST_NAMES);
      l = pick(LAST_NAMES);
    }
    usedNames.add(`${f} ${l}`);
    return [f, l];
  };

  for (const p of PERSONA_MEMBERS) {
    uniqueName(p.first, p.last);
    members.push({ ...p, status: "actif" });
  }
  let nicknameIndex = 0;
  for (let i = members.length; i < TOTAL_MEMBERS; i += 1) {
    const [first, last] = uniqueName(pick(FIRST_NAMES), pick(LAST_NAMES));
    const extra = OTHER_COMMISSIONS[i - PERSONA_MEMBERS.length] || {};
    const isMeneur = i >= 20 && i < 23; // 3 autres meneurs
    let status = "actif";
    if (i >= TOTAL_MEMBERS - 4 && i < TOTAL_MEMBERS - 1) status = "ancien";
    if (i === TOTAL_MEMBERS - 1) status = "supprime";
    members.push({
      first,
      last,
      nickname: chance(0.35) ? NICKNAMES[nicknameIndex++ % NICKNAMES.length] : null,
      roles: [...(extra.roles || []), ...(isMeneur ? ["meneur"] : [])],
      commissions: extra.commissions || [],
      status,
      birthdaySoon: i === 10,
    });
  }
  return members;
};

const seedDemo = async ({ force = false, log = console.log } = {}) => {
  if (!config.demo.enabled && !force) {
    throw new Error("Refusé : le jeu de démo efface toutes les données. Activez DEMO_MODE=true (ou --force en local).");
  }

  await migrate({ log: () => {} });

  await withTransaction(async (db) => {
    // Remise à zéro des données (les tables de référence rôles/commissions sont conservées)
    await db.query(`
      TRUNCATE audit_log, user_commissions, user_roles, memberships, seasons, users RESTART IDENTITY CASCADE
    `);
    await db.query("DELETE FROM roles WHERE NOT is_system");

    // Saisons : elles commencent le dernier lundi de septembre
    const { rows: seasons } = await db.query(`
      INSERT INTO seasons (label, start_date, end_date, is_current) VALUES
        ('2025-2026', '2025-09-29', '2026-09-27', false),
        ('2026-2027', '2026-09-28', '2027-09-26', true)
      RETURNING id, label
    `);
    const previousSeason = seasons.find((s) => s.label === "2025-2026").id;
    const currentSeason = seasons.find((s) => s.label === "2026-2027").id;

    const { rows: roleRows } = await db.query("SELECT id, key FROM roles");
    const roleId = Object.fromEntries(roleRows.map((r) => [r.key, r.id]));
    const { rows: commissionRows } = await db.query("SELECT id, key FROM commissions");
    const commissionId = Object.fromEntries(commissionRows.map((c) => [c.key, c.id]));

    const members = buildMembers();
    for (const [index, m] of members.entries()) {
      const deleted = m.status === "supprime";
      const slug = `${m.first}.${m.last}`
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[^a-zA-Z.]/g, "")
        .toLowerCase();

      const { rows } = await db.query(
        `INSERT INTO users (
           email, first_name, last_name, nickname,
           address, address_public, phone, phone_public, contact_email, contact_email_public,
           costume_top_size, costume_top_public, costume_bottom_size, costume_bottom_public,
           birth_date, birth_year_public, joined_year, status, archived_at, deleted_at,
           onboarding_done, demo_persona)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
         RETURNING id`,
        [
          deleted ? null : `${slug}@demo.batala-lr.invalid`,
          m.first,
          m.last.toUpperCase(),
          deleted ? null : m.nickname,
          deleted ? null : `${1 + Math.floor(rand() * 90)} ${pick(STREETS)}, 17000 La Rochelle`,
          !chance(0.2),
          deleted ? null : `06 00 ${String(index).padStart(2, "0")} ${String(Math.floor(rand() * 100)).padStart(2, "0")} ${String(Math.floor(rand() * 100)).padStart(2, "0")}`,
          !chance(0.25),
          deleted ? null : `${slug}@demo.batala-lr.invalid`,
          !chance(0.15),
          deleted ? null : pick(SIZES),
          !chance(0.1),
          deleted ? null : pick(SIZES),
          !chance(0.1),
          deleted ? null : birthDate(m.birthdaySoon),
          !chance(0.3),
          2005 + Math.floor(rand() * 22),
          m.status,
          m.status === "ancien" ? new Date(Date.now() - 200 * 86400000) : null,
          deleted ? new Date(Date.now() - 30 * 86400000) : null,
          Boolean(m.persona),
          m.persona || null,
        ]
      );
      const userId = rows[0].id;

      if (deleted) continue; // anonymisé : ni rôles, ni commissions, ni adhésion en cours

      for (const role of m.roles || []) {
        await db.query("INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)", [userId, roleId[role]]);
      }
      for (const [key, level] of m.commissions || []) {
        await db.query(
          "INSERT INTO user_commissions (user_id, commission_id, season_id, level) VALUES ($1, $2, $3, $4)",
          [userId, commissionId[key], currentSeason, level]
        );
      }

      // Adhésions : saison précédente presque toujours réglée, saison en cours variée
      await db.query(
        "INSERT INTO memberships (user_id, season_id, dues_status, deposit_given) VALUES ($1, $2, $3, true)",
        [userId, previousSeason, chance(0.9) ? "payee" : "partielle"]
      );
      if (m.status === "actif") {
        const r = rand();
        const dues = r < 0.65 ? "payee" : r < 0.85 ? "partielle" : "non_payee";
        await db.query(
          "INSERT INTO memberships (user_id, season_id, dues_status, deposit_given) VALUES ($1, $2, $3, $4)",
          [userId, currentSeason, dues, chance(0.8)]
        );
      }
    }
    log(`✓ Démo : ${members.length} membres fictifs, 2 saisons (2026-2027 en cours), ${PERSONA_MEMBERS.length} profils de démonstration`);
  });
};

if (require.main === module) {
  seedDemo({ force: process.argv.includes("--force") })
    .then(() => pool.end())
    .catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
}

module.exports = { seedDemo, isoDate };
