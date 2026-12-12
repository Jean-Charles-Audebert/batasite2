/**
 * Lecture des profils, avec filtrage par visibilité et par droits.
 * Règle : un champ masqué n'est JAMAIS envoyé au navigateur d'un membre qui n'a pas le droit de le voir.
 *
 *  - le membre lui-même voit tout son profil (y compris sa cotisation et sa caution) ;
 *  - members.read_private (meneurs, bureau…) voit tous les champs, cotisations et cautions ;
 *  - dues.manage (trésorerie) voit cotisations et cautions ;
 *  - instruments.read voit tous les instruments en cours d'un membre ;
 *  - les autres membres voient les champs publics et l'instrument principal.
 */
const { pool } = require("../db/pool");
const { displayName, hasPermission } = require("../auth/permissions");
const { avatarUrl } = require("../lib/avatars");
const { pupitreLabel } = require("../lib/pupitres");

// Champs de coordonnées et leur case de visibilité
const CONTACT_FIELDS = [
  { key: "address", column: "address", flag: "address_public" },
  { key: "phone", column: "phone", flag: "phone_public" },
  { key: "contactEmail", column: "contact_email", flag: "contact_email_public" },
  { key: "costumeTopSize", column: "costume_top_size", flag: "costume_top_public" },
  { key: "costumeBottomSize", column: "costume_bottom_size", flag: "costume_bottom_public" },
];

// Badges visibles d'une liste de membres (rôles avec badge visible + commissions de la saison en cours)
const loadBadges = async (userIds) => {
  if (!userIds.length) return new Map();
  const { rows } = await pool.query(
    `SELECT ur.user_id, 'role' AS kind, r.key, r.label, r.badge_color AS color, NULL AS level, 0 AS pos
       FROM user_roles ur JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = ANY($1) AND r.badge_visible AND NOT r.is_secret
     UNION ALL
     SELECT uc.user_id, 'commission', c.key, c.label, c.badge_color, uc.level, c.position
       FROM user_commissions uc
       JOIN commissions c ON c.id = uc.commission_id
       JOIN seasons s ON s.id = uc.season_id AND s.is_current
      WHERE uc.user_id = ANY($1)
     ORDER BY 1, 2 DESC, 7, 4`,
    [userIds]
  );
  const byUser = new Map();
  for (const r of rows) {
    if (!byUser.has(r.user_id)) byUser.set(r.user_id, { roles: [], commissions: [] });
    const entry = { key: r.key, label: r.label, badge: { color: r.color } };
    if (r.kind === "role") byUser.get(r.user_id).roles.push(entry);
    else byUser.get(r.user_id).commissions.push({ ...entry, level: r.level });
  }
  return byUser;
};

/**
 * Trombinoscope : membres actifs, avec avatar, nom affiché, badges, pupitre et anniversaire (jour/mois).
 */
const listTrombinoscope = async (viewer) => {
  const { rows } = await pool.query(
    `SELECT u.id, u.first_name, u.last_name, u.nickname, u.avatar_path,
            EXTRACT(MONTH FROM u.birth_date)::int AS birth_month,
            EXTRACT(DAY FROM u.birth_date)::int AS birth_day,
            coalesce(i.pupitre, u.pupitre) AS pupitre, i.code AS instrument_code
       FROM users u
       LEFT JOIN instrument_assignments a ON a.user_id = u.id AND a.end_date IS NULL AND a.is_primary
       LEFT JOIN instruments i ON i.id = a.instrument_id
      WHERE u.status = 'actif'
      ORDER BY lower(coalesce(u.nickname, u.first_name)), u.last_name`
  );
  const badges = await loadBadges(rows.map((r) => r.id));
  return rows.map((r) => ({
    id: r.id,
    displayName: displayName(r),
    firstName: r.first_name,
    lastName: r.last_name,
    nickname: r.nickname,
    avatarPath: avatarUrl(r.avatar_path),
    pupitre: r.pupitre,
    instrumentCode: r.instrument_code,
    birthday: r.birth_month ? { month: r.birth_month, day: r.birth_day } : null,
    isMe: r.id === viewer.id,
    ...(badges.get(r.id) || { roles: [], commissions: [] }),
  }));
};

/**
 * Profil complet d'un membre actif, filtré selon le membre qui consulte.
 * Retourne null si le membre n'existe pas ou n'est pas actif.
 */
const getProfile = async (userId, viewer) => {
  const { rows } = await pool.query("SELECT * FROM users WHERE id = $1 AND status = 'actif'", [userId]);
  const u = rows[0];
  if (!u) return null;

  const isSelf = u.id === viewer.id;
  const seesPrivate = isSelf || hasPermission(viewer, "members.read_private");
  const seesDues = seesPrivate || hasPermission(viewer, "dues.manage");
  const seesAllInstruments = isSelf || hasPermission(viewer, "instruments.read");

  // Coordonnées : valeur + visibilité. Un champ masqué n'est inclus que pour qui a le droit de le voir.
  const fields = {};
  for (const f of CONTACT_FIELDS) {
    const isPublic = u[f.flag];
    if (isPublic || seesPrivate) {
      fields[f.key] = { value: u[f.column], public: isPublic };
    }
  }

  // Anniversaire : jour et mois pour tous ; année si publique ou droit de voir
  let birthday = null;
  if (u.birth_date) {
    const d = new Date(u.birth_date);
    birthday = { day: d.getDate(), month: d.getMonth() + 1, yearPublic: u.birth_year_public };
    if (u.birth_year_public || seesPrivate) birthday.year = d.getFullYear();
  }

  // Instruments en cours : principal pour tous, tous pour soi et pour qui consulte les instruments
  const { rows: instruments } = await pool.query(
    `SELECT i.id, i.code, i.pupitre, i.is_personal, i.has_light, a.is_primary, a.start_date,
            EXISTS (SELECT 1 FROM repair_requests r WHERE r.instrument_id = i.id AND r.status <> 'resolu') AS needs_repair
       FROM instrument_assignments a JOIN instruments i ON i.id = a.instrument_id
      WHERE a.user_id = $1 AND a.end_date IS NULL ${seesAllInstruments ? "" : "AND a.is_primary"}
      ORDER BY a.is_primary DESC, i.code`,
    [u.id]
  );
  const primary = instruments.find((i) => i.is_primary);

  // Adhésion de la saison en cours
  let membership;
  if (seesDues) {
    const { rows: ms } = await pool.query(
      `SELECT s.label AS season, m.dues_status, m.deposit_given
         FROM seasons s LEFT JOIN memberships m ON m.season_id = s.id AND m.user_id = $1
        WHERE s.is_current`,
      [u.id]
    );
    membership = ms[0]
      ? { season: ms[0].season, duesStatus: ms[0].dues_status || "non_payee", depositGiven: Boolean(ms[0].deposit_given) }
      : null;
  }

  const badges = (await loadBadges([u.id])).get(u.id) || { roles: [], commissions: [] };

  return {
    id: u.id,
    isMe: isSelf,
    displayName: displayName(u),
    firstName: u.first_name,
    lastName: u.last_name,
    nickname: u.nickname,
    avatarPath: avatarUrl(u.avatar_path),
    joinedYear: u.joined_year,
    pupitre: primary?.pupitre || u.pupitre || null,
    pupitreLabel: pupitreLabel(primary?.pupitre || u.pupitre),
    instruments: instruments.map((i) => ({
      id: i.id,
      code: i.code,
      pupitre: i.pupitre,
      isPrimary: i.is_primary,
      isPersonal: i.is_personal,
      hasLight: i.has_light,
      needsRepair: i.needs_repair,
    })),
    birthday,
    fields,
    ...(membership !== undefined ? { membership } : {}),
    // Coupe de costume (dotation de son pupitre) : pour soi et pour qui voit les champs masqués
    ...(isSelf || seesPrivate ? { costumeCut: u.costume_cut } : {}),
    // Préférences : visibles et modifiables uniquement par le membre lui-même
    ...(isSelf ? { preferences: { notifyEmail: u.notify_email } } : {}),
    ...badges,
  };
};

module.exports = { CONTACT_FIELDS, listTrombinoscope, getProfile };
