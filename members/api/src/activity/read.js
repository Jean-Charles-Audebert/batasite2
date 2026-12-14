/**
 * Lecture du journal d'activité, du plus récent au plus ancien, par pages (avant = id de la dernière ligne reçue),
 * pour une vue : connexions (réussies ou non), parcours (pages vues) ou erreurs. Filtre possible sur un membre.
 */
const { pool } = require("../db/pool");
const { person, userColumns } = require("../admin/auditLog");

const PAGE = 50;
const KINDS = { connexions: ["connexion", "echec"], parcours: ["page"], erreurs: ["erreur"] };
const VIEWS = Object.keys(KINDS);

const toEntry = (r) => ({
  id: Number(r.id),
  kind: r.kind,
  at: r.created_at,
  member: person(r, "member"),
  path: r.path,
  detail: r.detail,
});

const listActivity = async ({ view, userId, before }) => {
  const params = [KINDS[view]];
  const where = ["a.kind = ANY($1)"];
  if (userId) where.push(`a.user_id = $${params.push(userId)}`);
  if (before) where.push(`a.id < $${params.push(before)}`);
  const { rows } = await pool.query(
    `SELECT a.id, a.kind, a.path, a.detail, a.created_at, ${userColumns("u", "member")}
       FROM activity_log a LEFT JOIN users u ON u.id = a.user_id
      WHERE ${where.join(" AND ")}
      ORDER BY a.id DESC LIMIT ${PAGE + 1}`,
    params,
  );
  return { entries: rows.slice(0, PAGE).map(toEntry), more: rows.length > PAGE };
};

module.exports = { VIEWS, listActivity };
