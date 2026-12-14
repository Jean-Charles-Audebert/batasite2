/**
 * Droits d'un membre = union des permissions de ses rôles
 * et de ses commissions de la saison en cours (élu ou suppléant, mêmes droits).
 * Le bureau est formé des membres des commissions : chaque commission porte donc
 * les droits du bureau en plus de ceux de son domaine.
 */
const { pool } = require("../db/pool");
const { avatarUrl } = require("../lib/avatars");

const PERMISSIONS = Object.freeze([
  "members.read_private",
  "members.manage",
  "members.delete",
  "dues.manage",
  "seasons.manage",
  "roles.manage",
  "instruments.read",
  "instruments.manage",
  "repairs.notify",
  "events.manage",
  "costumes.read",
  "costumes.manage",
  "treasury.read",
  "treasury.manage",
  "tour.read",
  "tour.manage",
]);

// Permission spéciale ('*') d'un rôle secret : toutes les permissions, présentes et futures.
// Ce statut n'est jamais renvoyé par l'API (voir publicMember dans routes/auth.js).
const ALL = "*";

// Nom affiché partout : surnom, sinon « Prénom N. »
const displayName = (user) => {
  if (user.nickname) return user.nickname;
  const initial = user.last_name ? ` ${user.last_name.charAt(0).toUpperCase()}.` : "";
  return `${user.first_name}${initial}`;
};

/**
 * Charge un membre actif avec ses rôles, commissions (saison en cours) et permissions.
 * Retourne null si le membre n'existe pas ou n'est plus actif.
 */
const loadMemberContext = async (userId, db = pool) => {
  const { rows } = await db.query(
    `SELECT id, email, first_name, last_name, nickname, avatar_path, status, token_version,
            onboarding_done, demo_persona
       FROM users WHERE id = $1`,
    [userId]
  );
  const user = rows[0];
  if (!user || user.status !== "actif") return null;

  const { rows: roles } = await db.query(
    `SELECT r.key, r.label, r.permissions, r.badge_icon, r.badge_color, r.badge_visible, r.is_secret
       FROM user_roles ur JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = $1
      ORDER BY r.is_system DESC, r.label`,
    [userId]
  );

  const { rows: commissions } = await db.query(
    `SELECT c.key, c.label, c.permissions, c.badge_icon, c.badge_color, uc.level
       FROM user_commissions uc
       JOIN commissions c ON c.id = uc.commission_id
       JOIN seasons s ON s.id = uc.season_id AND s.is_current
      WHERE uc.user_id = $1
      ORDER BY c.position`,
    [userId]
  );

  const permissions = new Set();
  for (const r of roles) r.permissions.forEach((p) => permissions.add(p));
  for (const c of commissions) c.permissions.forEach((p) => permissions.add(p));
  const isSuperAdmin = permissions.has(ALL);
  if (isSuperAdmin) {
    permissions.delete(ALL);
    PERMISSIONS.forEach((p) => permissions.add(p));
  }

  return {
    id: user.id,
    email: user.email,
    firstName: user.first_name,
    lastName: user.last_name,
    nickname: user.nickname,
    displayName: displayName(user),
    avatarPath: avatarUrl(user.avatar_path),
    tokenVersion: user.token_version,
    onboardingDone: user.onboarding_done,
    demoPersona: user.demo_persona,
    isSuperAdmin,
    // Les rôles secrets ne figurent jamais dans les données du membre
    roles: roles
      .filter((r) => !r.is_secret)
      .map(({ key, label, badge_icon, badge_color, badge_visible }) => ({
        key,
        label,
        badge: { icon: badge_icon, color: badge_color, visible: badge_visible },
      })),
    commissions: commissions.map(({ key, label, badge_icon, badge_color, level }) => ({
      key,
      label,
      level,
      badge: { icon: badge_icon, color: badge_color },
    })),
    permissions: [...permissions].sort(),
  };
};

// Un rôle secret à '*' a toutes les permissions, y compris celles qui n'existent pas encore dans PERMISSIONS
const hasPermission = (member, permission) =>
  Boolean(member && (member.isSuperAdmin || member.permissions.includes(permission)));

module.exports = { PERMISSIONS, displayName, loadMemberContext, hasPermission };
