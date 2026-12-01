/**
 * Import initial des données réelles (mise en production), en une seule transaction :
 *  - saison en cours (members-import.json) ;
 *  - parc d'instruments (instruments.json, export Firebase) ;
 *  - membres, adhésions, rôles (meneur, bureau), commissions (élus) et instruments attribués ;
 *  - rôle super admin pour l'adresse donnée, avec un lien d'activation affiché ici (aucun e-mail).
 *
 * Aucun compte n'est activé : les membres ont une adresse mais pas de mot de passe (« à inviter »).
 * Le bureau les invite ensuite depuis Gestion > Membres.
 *
 * Ne tourne que sur une base vide et hors mode démo. Sans --appliquer, simple vérification.
 *
 * Utilisation (fichiers dans DATA_DIR, par défaut members/api/data) :
 *   node src/admin/importInitial.js --super-admin adresse@exemple.fr            (vérification)
 *   node src/admin/importInitial.js --super-admin adresse@exemple.fr --appliquer
 */
const fs = require("fs");
const path = require("path");
const { config } = require("../config");
const { pool, withTransaction } = require("../db/pool");
const { migrate } = require("../db/migrate");
const { createToken } = require("../../../../shared/tokens");
const { audit } = require("../lib/audit");
const { PUPITRE_KEYS } = require("../lib/pupitres");

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, "../../data"));
const ROLE_KEYS = new Set(["meneur", "bureau"]);
const COMMISSION_KEYS = new Set(["tresorerie", "secretariat", "tour", "evenement", "instru", "costume", "communication"]);
const INVITATION_DAYS = 7;

const args = process.argv.slice(2);
const apply = args.includes("--appliquer");
const superAdminEmail = (args[args.indexOf("--super-admin") + 1] || "").trim().toLowerCase();

const readJson = (name) => {
  const file = path.join(DATA_DIR, name);
  if (!fs.existsSync(file)) throw new Error(`Fichier manquant : ${file}`);
  return JSON.parse(fs.readFileSync(file, "utf8"));
};

// Contrôles avant toute écriture : on préfère refuser que d'importer à moitié
const check = (data, instruments) => {
  const errors = [];
  const { members, season } = data;
  if (!/^\d{4}-\d{4}$/.test(season?.label || "")) errors.push("saison absente ou mal formée");
  if (!Array.isArray(members) || !members.length) errors.push("aucun membre");
  const codes = new Set(instruments.map((i) => i.code));
  const emails = new Set();
  const used = new Set();
  const elected = new Set();
  members.forEach((m, i) => {
    const where = `membre n°${i + 1}`;
    if (!m.firstName || !m.lastName) errors.push(`${where} : prénom ou nom manquant`);
    if (m.email) {
      if (emails.has(m.email)) errors.push(`${where} : e-mail en double`);
      emails.add(m.email);
    }
    if (m.homePupitre && !PUPITRE_KEYS.includes(m.homePupitre)) errors.push(`${where} : pupitre inconnu`);
    for (const r of m.roles || []) if (!ROLE_KEYS.has(r)) errors.push(`${where} : rôle inconnu ${r}`);
    if (m.commission) {
      if (!COMMISSION_KEYS.has(m.commission)) errors.push(`${where} : commission inconnue`);
      if (m.commissionLevel === "elu") {
        if (elected.has(m.commission)) errors.push(`${where} : deuxième élu de la commission ${m.commission}`);
        elected.add(m.commission);
      }
    }
    for (const c of m.instrumentCodes || []) {
      if (!codes.has(c)) errors.push(`${where} : instrument ${c} absent du parc`);
      if (used.has(c)) errors.push(`${where} : instrument ${c} attribué deux fois`);
      used.add(c);
    }
  });
  if (!superAdminEmail) errors.push("--super-admin <adresse> obligatoire");
  else if (!emails.has(superAdminEmail)) errors.push("l'adresse --super-admin ne correspond à aucun membre du fichier");
  return errors;
};

const run = async () => {
  if (config.demo.enabled) throw new Error("Import refusé : DEMO_MODE est actif (base de démonstration)");
  const data = readJson("members-import.json");
  const { instruments } = readJson("instruments.json");

  const errors = check(data, instruments);
  if (errors.length) {
    console.error(`✗ ${errors.length} problème(s), rien n'a été importé :`);
    for (const e of errors.slice(0, 30)) console.error(`  - ${e}`);
    process.exitCode = 1;
    return;
  }

  await migrate();
  const { rows: existing } = await pool.query("SELECT count(*)::int AS n FROM users");
  if (existing[0].n > 0) throw new Error(`Import refusé : la base contient déjà ${existing[0].n} membre(s)`);

  const { members, season } = data;
  const count = (f) => members.filter(f).length;
  console.log(`Saison ${season.label} (${season.startDate} → ${season.endDate}), cotisations : ${data.duesStatus}`);
  console.log(`${instruments.length} instruments · ${members.length} membres · ${count((m) => m.email)} avec e-mail`);
  console.log(`${count((m) => m.roles?.includes("meneur"))} meneurs · ${count((m) => m.commission)} en commission · ${members.reduce((n, m) => n + (m.instrumentCodes?.length || 0), 0)} instruments attribués`);

  if (!apply) {
    console.log("\n✓ Vérification réussie. Relancez avec --appliquer pour importer.");
    return;
  }

  const link = await withTransaction(async (db) => {
    const { rows: seasonRows } = await db.query(
      "INSERT INTO seasons (label, start_date, end_date, is_current) VALUES ($1, $2, $3, true) RETURNING id",
      [season.label, season.startDate, season.endDate]
    );
    const seasonId = seasonRows[0].id;

    // Parc : complété si déjà présent (codes existants conservés)
    const instrumentId = new Map();
    for (const it of instruments) {
      const { rows } = await db.query(
        `INSERT INTO instruments (code, pupitre, is_personal, has_sticker, has_light, observation)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (code) DO UPDATE SET code = EXCLUDED.code RETURNING id`,
        [it.code, it.pupitre, Boolean(it.isPersonal), Boolean(it.hasSticker), Boolean(it.hasLight), it.observation || null]
      );
      instrumentId.set(it.code, rows[0].id);
    }

    const { rows: roleRows } = await db.query("SELECT id, key FROM roles");
    const roleId = Object.fromEntries(roleRows.map((r) => [r.key, r.id]));
    const { rows: commissionRows } = await db.query("SELECT id, key FROM commissions");
    const commissionId = Object.fromEntries(commissionRows.map((c) => [c.key, c.id]));

    let superAdminId = null;
    for (const m of members) {
      const { rows } = await db.query(
        `INSERT INTO users (first_name, last_name, nickname, email, contact_email, phone, address,
                            birth_date, joined_year, pupitre)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [
          m.firstName,
          m.lastName.toUpperCase(),
          m.nickname || null,
          m.email || null,
          m.contactEmail || null,
          m.phone || null,
          m.address || null,
          m.birthDate || null,
          m.joinedYear && m.joinedYear >= 1990 ? m.joinedYear : null,
          m.homePupitre || null,
        ]
      );
      const id = rows[0].id;
      await db.query("INSERT INTO memberships (user_id, season_id, dues_status) VALUES ($1, $2, $3)", [
        id,
        seasonId,
        data.duesStatus === "payee" ? "payee" : "non_payee",
      ]);
      for (const r of m.roles || []) await db.query("INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)", [id, roleId[r]]);
      if (m.commission) {
        await db.query("INSERT INTO user_commissions (user_id, commission_id, season_id, level) VALUES ($1, $2, $3, $4)", [
          id,
          commissionId[m.commission],
          seasonId,
          m.commissionLevel === "elu" ? "elu" : "suppleant",
        ]);
      }
      // Le premier instrument de la liste est le principal (il donne le pupitre)
      for (const [i, code] of (m.instrumentCodes || []).entries()) {
        await db.query("INSERT INTO instrument_assignments (instrument_id, user_id, is_primary) VALUES ($1, $2, $3)", [
          instrumentId.get(code),
          id,
          i === 0,
        ]);
      }
      if (m.email === superAdminEmail) superAdminId = id;
    }

    // Super admin : rôle secret, jamais affiché ; premier accès par un lien affiché dans ce terminal
    await db.query("INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)", [superAdminId, roleId.super_admin]);
    const { token, tokenHash } = createToken();
    await db.query(
      `UPDATE users SET password_reset_token = $1, token_purpose = 'invitation',
              password_reset_expires = now() + make_interval(days => $2) WHERE id = $3`,
      [tokenHash, INVITATION_DAYS, superAdminId]
    );
    await audit(db, {
      actorId: null,
      action: "import.initial",
      targetType: "season",
      targetId: seasonId,
      details: { members: members.length, instruments: instruments.length },
    });
    return `${config.frontendUrl}/activer?jeton=${token}`;
  });

  console.log("\n✓ Import terminé. Aucun membre n'a de compte actif ni n'a reçu d'e-mail.");
  console.log(`\nVotre accès (lien personnel, valable ${INVITATION_DAYS} jours, à ne pas partager) :\n${link}\n`);
};

run()
  .catch((err) => {
    console.error(`✗ ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
