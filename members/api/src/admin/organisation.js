/**
 * Organisation de l'association : saisons, rôles et commissions (élu / suppléants).
 * Les rôles secrets n'apparaissent jamais ici et ne peuvent pas être attribués depuis l'application.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { displayName, hasPermission } = require("../auth/permissions");
const { avatarUrl } = require("../lib/avatars");
const { audit } = require("../lib/audit");
const { syncSeasonDues } = require("../treasury/dues");

const person = (u) => ({
  id: u.id,
  displayName: displayName(u),
  firstName: u.first_name,
  lastName: u.last_name,
  nickname: u.nickname,
  avatarPath: avatarUrl(u.avatar_path),
});

// ------------------------------------------------------------------ Saisons
const listSeasons = async () => {
  const { rows } = await pool.query(
    `SELECT s.*, COUNT(m.user_id)::int AS members,
            COUNT(m.user_id) FILTER (WHERE m.dues_status = 'payee')::int AS paid,
            COUNT(m.user_id) FILTER (WHERE m.dues_status = 'partielle')::int AS partial,
            COUNT(m.user_id) FILTER (WHERE m.deposit_given)::int AS deposits
       FROM seasons s LEFT JOIN memberships m ON m.season_id = s.id
      GROUP BY s.id ORDER BY s.start_date DESC`
  );
  return rows.map((s) => ({
    id: s.id,
    label: s.label,
    startDate: s.start_date,
    endDate: s.end_date,
    isCurrent: s.is_current,
    duesAmount: s.dues_amount === null ? null : Number(s.dues_amount),
    stats: { members: s.members, paid: s.paid, partial: s.partial, deposits: s.deposits },
  }));
};

// Montant de la cotisation d'une saison ; les recettes des cotisations payées sans montant précisé suivent
const setSeasonDuesAmount = (seasonId, amount, actor) =>
  withTransaction(async (db) => {
    const { rows } = await db.query("UPDATE seasons SET dues_amount = $1 WHERE id = $2 RETURNING label", [amount, seasonId]);
    if (!rows.length) throw new HttpError(404, "Saison introuvable");
    await syncSeasonDues(db, seasonId);
    await audit(db, { actorId: actor.id, action: "season.dues_amount", targetType: "season", targetId: seasonId, details: { amount } });
  });

// Dernier lundi de septembre d'une année
const lastMondayOfSeptember = (year) => {
  const d = new Date(Date.UTC(year, 8, 30));
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() - 1);
  return d;
};
const iso = (d) => d.toISOString().slice(0, 10);

/**
 * Ouvre la saison suivante : elle devient la saison en cours, chaque membre actif y a une adhésion
 * (cotisation « non payée », caution reconduite), et les commissions peuvent être reconduites.
 */
const openNextSeason = ({ carryCommissions }, actor) =>
  withTransaction(async (db) => {
    const { rows: current } = await db.query("SELECT * FROM seasons WHERE is_current");
    const startYear = current.length ? Number(current[0].label.slice(5)) : new Date().getFullYear();
    const label = `${startYear}-${startYear + 1}`;
    const { rows: exists } = await db.query("SELECT 1 FROM seasons WHERE label = $1", [label]);
    if (exists.length) throw new HttpError(409, `La saison ${label} existe déjà`);

    const start = lastMondayOfSeptember(startYear);
    const end = new Date(lastMondayOfSeptember(startYear + 1).getTime() - 86400000);
    await db.query("UPDATE seasons SET is_current = false WHERE is_current");
    const { rows } = await db.query(
      "INSERT INTO seasons (label, start_date, end_date, is_current, dues_amount) VALUES ($1, $2, $3, true, $4) RETURNING id",
      [label, iso(start), iso(end), current[0]?.dues_amount ?? null]
    );
    const seasonId = rows[0].id;
    const previousId = current[0]?.id;

    const { rowCount: memberships } = await db.query(
      `INSERT INTO memberships (user_id, season_id, deposit_given)
       SELECT u.id, $1, COALESCE((SELECT m.deposit_given FROM memberships m WHERE m.user_id = u.id AND m.season_id = $2), false)
         FROM users u WHERE u.status = 'actif'`,
      [seasonId, previousId || null]
    );
    let commissions = 0;
    if (carryCommissions && previousId) {
      ({ rowCount: commissions } = await db.query(
        `INSERT INTO user_commissions (user_id, commission_id, season_id, level)
         SELECT uc.user_id, uc.commission_id, $1, uc.level
           FROM user_commissions uc JOIN users u ON u.id = uc.user_id AND u.status = 'actif'
          WHERE uc.season_id = $2`,
        [seasonId, previousId]
      ));
    }
    await audit(db, { actorId: actor.id, action: "season.open", targetType: "season", targetId: seasonId, details: { label, memberships, commissions } });
    return { label, memberships, commissions };
  });

// ------------------------------------------------------------------ Rôles et commissions
const getOrganisation = async () => {
  const { rows: roles } = await pool.query(
    "SELECT id, key, label, is_system, badge_color FROM roles WHERE NOT is_secret ORDER BY is_system DESC, label"
  );
  const { rows: roleMembers } = await pool.query(
    `SELECT ur.role_id, u.id, u.first_name, u.last_name, u.nickname, u.avatar_path
       FROM user_roles ur JOIN users u ON u.id = ur.user_id AND u.status = 'actif'
       JOIN roles r ON r.id = ur.role_id AND NOT r.is_secret
      ORDER BY lower(coalesce(u.nickname, u.first_name))`
  );
  const { rows: commissions } = await pool.query("SELECT id, key, label, badge_color, permissions FROM commissions ORDER BY position");
  const { rows: commissionMembers } = await pool.query(
    `SELECT uc.commission_id, uc.level, u.id, u.first_name, u.last_name, u.nickname, u.avatar_path
       FROM user_commissions uc
       JOIN seasons s ON s.id = uc.season_id AND s.is_current
       JOIN users u ON u.id = uc.user_id AND u.status = 'actif'
      ORDER BY uc.level, lower(coalesce(u.nickname, u.first_name))`
  );
  const { rows: season } = await pool.query("SELECT label FROM seasons WHERE is_current");
  return {
    season: season[0]?.label || null,
    roles: roles.map((r) => ({
      key: r.key,
      label: r.label,
      isSystem: r.is_system,
      badge: { color: r.badge_color },
      members: roleMembers.filter((m) => m.role_id === r.id).map(person),
    })),
    commissions: commissions.map((c) => ({
      key: c.key,
      label: c.label,
      badge: { color: c.badge_color },
      permissions: c.permissions,
      members: commissionMembers.filter((m) => m.commission_id === c.id).map((m) => ({ ...person(m), level: m.level })),
    })),
  };
};

const visibleRole = async (db, key) => {
  const { rows } = await db.query("SELECT id, key, label, is_system FROM roles WHERE key = $1 AND NOT is_secret", [key]);
  if (!rows.length) throw new HttpError(404, "Rôle introuvable");
  return rows[0];
};

const activeMember = async (db, userId) => {
  const { rows } = await db.query("SELECT id FROM users WHERE id = $1 AND status = 'actif'", [userId]);
  if (!rows.length) throw new HttpError(404, "Membre introuvable ou inactif");
};

// Seul un admin du site peut donner ou retirer le rôle « Admin du site »
const checkRoleGrant = (role, actor) => {
  if (role.key === "admin_site" && !hasPermission(actor, "members.delete")) {
    throw new HttpError(403, "Seul un administrateur du site peut attribuer ce rôle");
  }
};

const grantRole = (userId, key, actor) =>
  withTransaction(async (db) => {
    const role = await visibleRole(db, key);
    checkRoleGrant(role, actor);
    await activeMember(db, userId);
    await db.query("INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [userId, role.id]);
    await audit(db, { actorId: actor.id, action: "role.grant", targetType: "member", targetId: userId, details: { role: key } });
  });

const revokeRole = (userId, key, actor) =>
  withTransaction(async (db) => {
    const role = await visibleRole(db, key);
    checkRoleGrant(role, actor);
    await db.query("DELETE FROM user_roles WHERE user_id = $1 AND role_id = $2", [userId, role.id]);
    await audit(db, { actorId: actor.id, action: "role.revoke", targetType: "member", targetId: userId, details: { role: key } });
  });

const slugify = (label) =>
  `perso_${label
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 40)}`;

// Rôles personnalisés : étiquette et badge (pas de permissions pour l'instant)
const createRole = (label, color, actor) =>
  withTransaction(async (db) => {
    try {
      const { rows } = await db.query(
        "INSERT INTO roles (key, label, is_system, badge_color) VALUES ($1, $2, false, $3) RETURNING key",
        [slugify(label), label, color]
      );
      await audit(db, { actorId: actor.id, action: "role.create", targetType: "role", details: { label } });
      return rows[0].key;
    } catch (err) {
      if (err.code === "23505") throw new HttpError(409, "Un rôle porte déjà ce nom");
      throw err;
    }
  });

const updateRole = (key, { label, color }, actor) =>
  withTransaction(async (db) => {
    const role = await visibleRole(db, key);
    if (role.is_system && label && label !== role.label) throw new HttpError(403, "Les rôles système ne peuvent pas être renommés");
    await db.query("UPDATE roles SET label = COALESCE($1, label), badge_color = COALESCE($2, badge_color) WHERE id = $3", [
      label || null,
      color || null,
      role.id,
    ]);
    await audit(db, { actorId: actor.id, action: "role.update", targetType: "role", details: { key, label, color } });
  });

const deleteRole = (key, actor) =>
  withTransaction(async (db) => {
    const role = await visibleRole(db, key);
    if (role.is_system) throw new HttpError(403, "Les rôles système ne peuvent pas être supprimés");
    await db.query("DELETE FROM user_roles WHERE role_id = $1", [role.id]);
    await db.query("DELETE FROM roles WHERE id = $1", [role.id]);
    await audit(db, { actorId: actor.id, action: "role.delete", targetType: "role", details: { key } });
  });

/**
 * Place un membre dans une commission (saison en cours) comme élu ou suppléant :
 * il entre ainsi au bureau. S'il y avait déjà un élu, celui-ci devient suppléant.
 */
const setCommissionMember = (commissionKey, userId, level, actor) =>
  withTransaction(async (db) => {
    const { rows: c } = await db.query("SELECT id, label FROM commissions WHERE key = $1", [commissionKey]);
    if (!c.length) throw new HttpError(404, "Commission introuvable");
    const { rows: season } = await db.query("SELECT id FROM seasons WHERE is_current");
    if (!season.length) throw new HttpError(409, "Aucune saison en cours");
    await activeMember(db, userId);
    if (level === "elu") {
      await db.query(
        "UPDATE user_commissions SET level = 'suppleant' WHERE commission_id = $1 AND season_id = $2 AND level = 'elu' AND user_id <> $3",
        [c[0].id, season[0].id, userId]
      );
    }
    await db.query(
      `INSERT INTO user_commissions (user_id, commission_id, season_id, level) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, commission_id, season_id) DO UPDATE SET level = EXCLUDED.level`,
      [userId, c[0].id, season[0].id, level]
    );
    await audit(db, { actorId: actor.id, action: "commission.set", targetType: "member", targetId: userId, details: { commission: commissionKey, level } });
  });

const removeCommissionMember = (commissionKey, userId, actor) =>
  withTransaction(async (db) => {
    const { rowCount } = await db.query(
      `DELETE FROM user_commissions uc USING commissions c, seasons s
        WHERE uc.commission_id = c.id AND c.key = $1 AND uc.season_id = s.id AND s.is_current AND uc.user_id = $2`,
      [commissionKey, userId]
    );
    if (!rowCount) throw new HttpError(404, "Ce membre ne fait pas partie de cette commission");
    await audit(db, { actorId: actor.id, action: "commission.remove", targetType: "member", targetId: userId, details: { commission: commissionKey } });
  });

module.exports = {
  listSeasons,
  setSeasonDuesAmount,
  openNextSeason,
  getOrganisation,
  grantRole,
  revokeRole,
  createRole,
  updateRole,
  deleteRole,
  setCommissionMember,
  removeCommissionMember,
};
