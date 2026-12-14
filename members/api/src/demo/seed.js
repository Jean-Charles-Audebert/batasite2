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
const fs = require("fs/promises");
const path = require("path");
const { AVATAR_DIR, saveAvatar } = require("../lib/avatars");
const { svgAvatar } = require("./avatarArt");
const { seedEvents } = require("./seedEvents");
const { seedTreasury } = require("./seedTreasury");
const { seedClaims } = require("./seedClaims");
const { seedClients } = require("./seedClients");
const { seedQuotes } = require("./seedQuotes");
const { seedAudit } = require("./seedAudit");
const { seedActivity } = require("./seedActivity");
const { seedInvoices, payDemoInvoices } = require("./seedInvoices");
const { seedCostumes, seedAssignments, seedLoans, seedEventCostumes, svgCostume } = require("./seedCostumes");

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
  { persona: "elu_instru", first: "Ilan", last: "Démo", nickname: "Clé de 12", commissions: [["instru", "elu"]] },
  { persona: "suppleant_instru", first: "Lou", last: "Démo", nickname: "Watt", commissions: [["instru", "suppleant"]] },
  { persona: "elu_tresorerie", first: "Tess", last: "Démo", nickname: null, commissions: [["tresorerie", "elu"]] },
  { persona: "elu_costume", first: "Coline", last: "Démo", nickname: "Paillettes", commissions: [["costume", "elu"]] },
  { persona: "elu_tour", first: "Théo", last: "Démo", nickname: "Roadie", commissions: [["tour", "elu"]] },
  { persona: "bureau", first: "Bruno", last: "Démo", nickname: "Président", commissions: [["communication", "elu"]] },
  { persona: "admin_site", first: "Ada", last: "Démo", nickname: "Admin", roles: ["admin_site"] },
];

// Pupitre de l'instrument principal des profils de démo
const PERSONA_PUPITRE = {
  membre: "caixa",
  meneur: "repinique",
  elu_instru: "basse1",
  suppleant_instru: "dobra",
  elu_tresorerie: "basse2",
  elu_costume: "caixa",
  elu_tour: "repinique",
  bureau: "caixa",
  admin_site: "dobra",
};

// Parc fictif (codes au format réel) : préfixe, nombre, poids moyen, part avec lumière
const PARC = [
  { pupitre: "basse1", prefix: "B1", count: 9, weight: 9.5, light: 1 },
  { pupitre: "basse2", prefix: "B2", count: 9, weight: 8.5, light: 1 },
  { pupitre: "dobra", prefix: "2B", count: 15, weight: 5.5, light: 0.8 },
  { pupitre: "caixa", prefix: "CC", count: 17, weight: 3.2, light: 0.6 },
  { pupitre: "repinique", prefix: "R", count: 14, weight: 2.4, light: 0.5 },
];
// Répartition des membres actifs par pupitre (les derniers restent sans instrument)
const DISTRIBUTION = ["basse1", "basse1", "basse2", "basse2", "dobra", "dobra", "dobra", "caixa", "caixa", "caixa", "repinique", "repinique"];

// Autres élus et quelques suppléants (tous au bureau)
const OTHER_COMMISSIONS = [
  { commissions: [["secretariat", "elu"]] },
  { commissions: [["tour", "suppleant"]] },
  { commissions: [["evenement", "elu"]] },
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

// Parc réel exporté de Firebase (tools/firebase-export) : DATA_DIR/instruments.json, facultatif
const INSTRUMENTS_FILE = path.join(
  path.resolve(process.env.DATA_DIR || path.join(__dirname, "../../data")),
  "instruments.json"
);
const PUPITRE_SET = new Set(["basse1", "basse2", "dobra", "caixa", "repinique"]);

const loadRealParc = (log) => {
  let raw;
  try {
    raw = require("fs").readFileSync(INSTRUMENTS_FILE, "utf8");
  } catch {
    return null;
  }
  const seen = new Set();
  const list = (JSON.parse(raw).instruments || []).filter((it) => {
    const ok = it.code && PUPITRE_SET.has(it.pupitre) && !seen.has(it.code);
    seen.add(it.code);
    return ok;
  });
  log(`✓ Démo : parc réel importé (${list.length} instruments) depuis ${INSTRUMENTS_FILE}`);
  return list.map((it) => ({
    code: String(it.code).slice(0, 30),
    pupitre: it.pupitre,
    isPersonal: Boolean(it.isPersonal),
    hasSticker: Boolean(it.hasSticker),
    hasLight: Boolean(it.hasLight),
    observation: it.observation ? String(it.observation).slice(0, 500) : null,
  }));
};

const seedDemo = async ({ force = false, log = console.log } = {}) => {
  if (!config.demo.enabled && !force) {
    throw new Error("Refusé : le jeu de démo efface toutes les données. Activez DEMO_MODE=true (ou --force en local).");
  }

  await migrate({ log: () => {} });

  let costumes = [];
  await withTransaction(async (db) => {
    // Remise à zéro des données (les tables de référence rôles/commissions sont conservées)
    await db.query(`
      TRUNCATE audit_log, activity_log, clients, costume_collections, treasury_entries, treasury_categories, outbox_emails, notifications, repair_requests, light_loans, light_equipment, event_reminders, event_guests, event_responses, events, event_series, venues,
               instrument_assignments, instruments,
               user_commissions, user_roles, memberships, seasons, users RESTART IDENTITY CASCADE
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
          Boolean(m.persona) && m.persona !== "membre", // « Membre » voit l'écran de première connexion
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
    // ---------------------------------------------------------- Parc d'instruments et attributions fictives
    // Parc réel (fichier exporté de Firebase) s'il est fourni, sinon parc fictif
    const realParc = loadRealParc(log);
    const instrumentIds = {};
    const register = (pupitre, personal, id) => {
      const key = personal ? `${pupitre}_perso` : pupitre;
      (instrumentIds[key] ||= []).push(id);
    };
    if (realParc) {
      for (const it of realParc) {
        const { rows } = await db.query(
          `INSERT INTO instruments (code, pupitre, is_personal, has_sticker, has_light, observation)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [it.code, it.pupitre, it.isPersonal, it.hasSticker, it.hasLight, it.observation]
        );
        register(it.pupitre, it.isPersonal, rows[0].id);
      }
    } else {
      for (const p of PARC) {
        for (let n = 1; n <= p.count; n += 1) {
          const { rows } = await db.query(
            `INSERT INTO instruments (code, pupitre, weight_kg, has_sticker, has_light, observation)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
            [
              `${p.prefix}-${String(n).padStart(2, "0")}`,
              p.pupitre,
              (p.weight + (rand() - 0.5)).toFixed(1),
              chance(0.7),
              chance(p.light),
              chance(0.12) ? pick(["Peau un peu détendue", "Rayure sur le fût", "Sangle neuve", "Vis de tension remplacée"]) : null,
            ]
          );
          register(p.pupitre, false, rows[0].id);
        }
      }
      // Quelques instruments personnels
      for (const [code, pupitre] of [["CC-perso01", "caixa"], ["R-perso01", "repinique"], ["R-perso02", "repinique"]]) {
        const { rows } = await db.query(
          "INSERT INTO instruments (code, pupitre, is_personal, has_light) VALUES ($1, $2, true, false) RETURNING id",
          [code, pupitre]
        );
        register(pupitre, true, rows[0].id);
      }
    }

    const { rows: activeUsers } = await db.query(
      "SELECT id, demo_persona FROM users WHERE status = 'actif' ORDER BY id"
    );
    const nextFree = (pupitre) => (instrumentIds[pupitre] || []).shift();
    let personalCaixa = instrumentIds.caixa_perso || [];
    let personalRep = instrumentIds.repinique_perso || [];
    const withoutInstrument = 3;
    for (const [i, u] of activeUsers.entries()) {
      if (!u.demo_persona && i >= activeUsers.length - withoutInstrument) break;
      const pupitre = PERSONA_PUPITRE[u.demo_persona] || DISTRIBUTION[i % DISTRIBUTION.length];
      let instrumentId;
      if (!u.demo_persona && pupitre === "caixa" && personalCaixa.length && chance(0.3)) instrumentId = personalCaixa.shift();
      else if (!u.demo_persona && pupitre === "repinique" && personalRep.length && chance(0.3)) instrumentId = personalRep.shift();
      else instrumentId = nextFree(pupitre);
      if (!instrumentId) continue;
      await db.query(
        "INSERT INTO instrument_assignments (instrument_id, user_id, is_primary, start_date) VALUES ($1, $2, true, $3)",
        [instrumentId, u.id, `${2019 + Math.floor(rand() * 7)}-10-0${1 + Math.floor(rand() * 8)}`]
      );
      // Quelques membres jouent aussi d'un second instrument
      if (chance(0.12)) {
        const other = pick(["caixa", "repinique"]);
        const second = other !== pupitre ? nextFree(other) : null;
        if (second) {
          await db.query(
            "INSERT INTO instrument_assignments (instrument_id, user_id, is_primary) VALUES ($1, $2, false)",
            [second, u.id]
          );
        }
      }
    }

    // ---------------------------------------------------------- Réparations à différents stades
    const personaId = async (key) =>
      (await db.query("SELECT id FROM users WHERE demo_persona = $1", [key])).rows[0]?.id;
    const elu = await personaId("elu_instru");
    const suppleant = await personaId("suppleant_instru");
    const { rows: held } = await db.query(
      `SELECT a.instrument_id, a.user_id, i.code, i.pupitre
         FROM instrument_assignments a JOIN instruments i ON i.id = a.instrument_id
         JOIN users u ON u.id = a.user_id
        WHERE a.end_date IS NULL AND a.is_primary AND u.demo_persona IS NULL
        ORDER BY a.instrument_id`
    );
    const isBass = (p) => p === "basse1" || p === "basse2";
    const REPAIRS = [
      { type: "peau", status: "ouvert", description: "La peau du dessous est fendue", daysAgo: 1 },
      { type: "lumieres", status: "ouvert", description: null, daysAgo: 2, light: true },
      { type: "autre", status: "ouvert", description: "La sangle se décroche pendant les défilés", daysAgo: 4 },
      { type: "lumieres", status: "pris_en_charge", assignee: suppleant, description: "Clignote puis s'éteint", daysAgo: 6, light: true },
      { type: "peau", status: "pris_en_charge", assignee: elu, description: null, daysAgo: 9 },
      { type: "peau", status: "resolu", assignee: elu, description: "Peau détendue", daysAgo: 30, note: "Peau changée" },
      { type: "lumieres", status: "resolu", assignee: suppleant, description: null, daysAgo: 45, light: true, note: "Câble batterie > module remplacé" },
    ];
    let heldIndex = 0;
    for (const r of REPAIRS) {
      const target = held.slice(heldIndex).find((h) => !r.light || h.pupitre !== "repinique");
      if (!target) break;
      heldIndex = held.indexOf(target) + 1;
      const checklist = r.light
        ? isBass(target.pupitre)
          ? { batterie_chargee: "oui", cable_ok: "non_verifie" }
          : { batterie_chargee: "oui", cable_module_led_ok: "oui", cable_batterie_module_ok: "non_verifie", panne_autre_batterie: "oui" }
        : {};
      const created = new Date(Date.now() - r.daysAgo * 86400000);
      const { rows } = await db.query(
        `INSERT INTO repair_requests (instrument_id, reported_by, type, checklist, description, status, assignee_id,
                                      resolution_note, resolved_by, resolved_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11) RETURNING id`,
        [
          target.instrument_id,
          target.user_id,
          r.type,
          JSON.stringify(checklist),
          r.description,
          r.status,
          r.assignee || null,
          r.note || null,
          r.status === "resolu" ? r.assignee : null,
          r.status === "resolu" ? new Date(created.getTime() + 5 * 86400000) : null,
          created,
        ]
      );
      // Notifications non lues pour la Com' Instru sur les signalements ouverts
      if (r.status === "ouvert") {
        for (const uid of [elu, suppleant]) {
          await db.query(
            "INSERT INTO notifications (user_id, type, title, body, link, created_at) VALUES ($1, 'repair.new', $2, $3, $4, $5)",
            [uid, `${target.code} : ${{ peau: "changer la peau", lumieres: "problème de lumières", autre: "autre problème" }[r.type]}`,
             "Signalé par un membre", `/reparations/${rows[0].id}`, created]
          );
        }
      }
    }

    // ---------------------------------------------------------- Matériel lumière et prêts
    const { rows: lit } = await db.query(
      `SELECT a.user_id, i.id AS instrument_id, i.pupitre
         FROM instrument_assignments a JOIN instruments i ON i.id = a.instrument_id
        WHERE a.end_date IS NULL AND a.is_primary AND i.has_light
        ORDER BY i.id`
    );
    const bass = (p) => p === "basse1" || p === "basse2";
    const litOthers = lit.filter((l) => !bass(l.pupitre)).length;
    const stock = {
      batterie: { prefix: "BAT", count: lit.length + 6 },
      module_commande: { prefix: "MOD", count: litOthers + 4 },
      cable_batterie_module: { prefix: "CBM", count: lit.length + 5 },
      cable_module_led: { prefix: "CML", count: litOthers + 5 },
    };
    const free = {};
    for (const [type, { prefix, count }] of Object.entries(stock)) {
      free[type] = [];
      for (let n = 1; n <= count; n += 1) {
        const { rows } = await db.query(
          "INSERT INTO light_equipment (code, type, observation) VALUES ($1, $2, $3) RETURNING id",
          [`${prefix}-${String(n).padStart(2, "0")}`, type, chance(0.08) ? pick(["Faux contact", "Autonomie réduite", "Gaine abîmée"]) : null]
        );
        free[type].push(rows[0].id);
      }
    }
    // Une pièce hors service par type
    for (const type of Object.keys(free)) {
      const id = free[type].pop();
      await db.query("UPDATE light_equipment SET out_of_service = true, observation = 'Hors service' WHERE id = $1", [id]);
    }
    for (const l of lit) {
      if (!chance(0.8)) continue; // les autres ont rendu leur kit (rangé en caisse)
      const kit = bass(l.pupitre)
        ? ["batterie", "cable_batterie_module"]
        : ["batterie", "module_commande", "cable_batterie_module", "cable_module_led"];
      for (const type of kit) {
        const equipmentId = free[type].shift();
        if (!equipmentId) continue;
        await db.query(
          "INSERT INTO light_loans (equipment_id, user_id, instrument_id, start_date) VALUES ($1, $2, $3, $4)",
          [equipmentId, l.user_id, l.instrument_id, `2026-10-0${1 + Math.floor(rand() * 8)}`]
        );
      }
    }

    const agenda = await seedEvents(db, await personaId("meneur"));
    log(`✓ Démo : agenda avec ${agenda.venues} lieux et ${agenda.events} événements`);
    log(`✓ Démo : ${await seedClients(db)} clients du Tour, ${await seedQuotes(db)} devis et ${await seedInvoices(db)} facture(s)`);

    costumes = await seedCostumes(db, rand);
    await seedEventCostumes(db);
    const treasury = await seedTreasury(db);
    log(`✓ Démo : trésorerie avec ${treasury.categories} catégories, ${treasury.entries} écritures, ${treasury.receipts} justificatifs, ${treasury.dues} cotisations encaissées et ${treasury.transfers} virements internes`);
    log(`✓ Démo : ${await seedClaims(db)} demandes de défraiement`);
    log(`✓ Démo : ${await payDemoInvoices(db)} paiement(s) de facture`);
    log(`✓ Démo : ${costumes.length} collections de costumes, ${await seedAssignments(db, rand)} pièces attribuées, ${await seedLoans(db)} prêts`);
    log(`✓ Démo : ${await seedAudit(db)} lignes au journal des modifications`);
    log(`✓ Démo : ${await seedActivity(db)} lignes au journal d'activité`);

    log(`✓ Démo : ${members.length} membres fictifs, 2 saisons (2026-2027 en cours), ${PERSONA_MEMBERS.length} profils de démonstration`);
  });

  // ---------------------------------------------------------- Avatars illustrés (~70 % des membres actifs)
  // On vide le dossier sans le supprimer : en production c'est un volume Docker (non supprimable)
  await fs.mkdir(AVATAR_DIR, { recursive: true });
  for (const file of await fs.readdir(AVATAR_DIR)) {
    await fs.rm(path.join(AVATAR_DIR, file), { force: true });
  }
  const sharp = require("sharp");
  const { rows: users } = await pool.query("SELECT id, demo_persona FROM users WHERE status = 'actif' ORDER BY id");
  let count = 0;
  for (const u of users) {
    if (u.demo_persona === "membre" || !chance(0.72)) continue; // « Membre » garde ses initiales
    const png = await sharp(Buffer.from(svgAvatar(rand))).png().toBuffer();
    const file = await saveAvatar(png);
    await pool.query("UPDATE users SET avatar_path = $1 WHERE id = $2", [file, u.id]);
    count += 1;
  }
  for (const c of costumes) {
    const file = await saveAvatar(await sharp(Buffer.from(svgCostume(c.colors))).png().toBuffer());
    await pool.query("UPDATE costume_collections SET photo_path = $1 WHERE id = $2", [file, c.id]);
  }
  log(`✓ Démo : ${count} avatars illustrés générés dans ${path.relative(process.cwd(), AVATAR_DIR) || AVATAR_DIR}`);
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
