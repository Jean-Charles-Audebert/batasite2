/**
 * Lecture du journal des modifications, du plus récent au plus ancien, par pages (avant = id de la dernière ligne
 * reçue). Filtres : domaine (début de l'action : member, event, treasury…) et auteur. Chaque ligne nomme son auteur et,
 * si elle existe encore, sa cible (membre, événement, facture…).
 */
const { pool } = require("../db/pool");
const { displayName } = require("../auth/permissions");
const { avatarUrl } = require("../lib/avatars");

const PAGE = 50;

// Libellé de la cible selon son type ; les membres sont nommés à part (nom d'usage)
const TARGET_LABELS = {
  event: "SELECT title FROM events WHERE id = a.target_id",
  quote: "SELECT number || ' · ' || title FROM quotes WHERE id = a.target_id",
  invoice: "SELECT number || ' · ' || title FROM invoices WHERE id = a.target_id",
  client: "SELECT name FROM clients WHERE id = a.target_id",
  expense_claim: "SELECT label FROM expense_claims WHERE id = a.target_id",
  treasury_entry: "SELECT label FROM treasury_entries WHERE id = a.target_id",
  instrument: "SELECT code FROM instruments WHERE id = a.target_id",
  light: "SELECT code FROM light_equipment WHERE id = a.target_id",
  costume_collection: "SELECT name FROM costume_collections WHERE id = a.target_id",
  costume_piece: "SELECT name FROM costume_pieces WHERE id = a.target_id",
  season: "SELECT label FROM seasons WHERE id = a.target_id",
  role: "SELECT label FROM roles WHERE id = a.target_id AND NOT is_secret",
  venue: "SELECT name FROM venues WHERE id = a.target_id",
  series: "SELECT title FROM event_series WHERE id = a.target_id",
};
const targetLabel = `CASE a.target_type ${Object.entries(TARGET_LABELS)
  .map(([type, query]) => `WHEN '${type}' THEN (${query})`)
  .join(" ")} END`;

const USER_COLUMNS = ["id", "first_name", "last_name", "nickname", "avatar_path"];
const userColumns = (alias, prefix) => USER_COLUMNS.map((c) => `${alias}.${c} AS ${prefix}_${c}`).join(", ");

const person = (r, prefix) =>
  r[`${prefix}_id`]
    ? {
        id: r[`${prefix}_id`],
        displayName: displayName({
          first_name: r[`${prefix}_first_name`],
          last_name: r[`${prefix}_last_name`],
          nickname: r[`${prefix}_nickname`],
        }),
        avatarPath: avatarUrl(r[`${prefix}_avatar_path`]),
      }
    : null;

const toEntry = (r) => ({
  id: Number(r.id),
  action: r.action,
  at: r.created_at,
  actor: person(r, "actor"),
  target: r.target_type
    ? { type: r.target_type, id: r.target_id, label: person(r, "target_user")?.displayName ?? r.target_label ?? null }
    : null,
  details: r.details,
});

const listAudit = async ({ domain, actorId, before } = {}) => {
  const where = [];
  const params = [];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replace("?", `$${params.length}`));
  };
  if (domain) add("split_part(a.action, '.', 1) = ?", domain);
  if (actorId) add("a.actor_id = ?", actorId);
  if (before) add("a.id < ?", before);
  const { rows } = await pool.query(
    `SELECT a.id, a.action, a.target_type, a.target_id, a.details, a.created_at, ${targetLabel} AS target_label,
            ${userColumns("au", "actor")}, ${userColumns("tu", "target_user")}
       FROM audit_log a
       LEFT JOIN users au ON au.id = a.actor_id
       LEFT JOIN users tu ON a.target_type IN ('member', 'user') AND tu.id = a.target_id
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY a.id DESC LIMIT ${PAGE + 1}`,
    params,
  );
  return { entries: rows.slice(0, PAGE).map(toEntry), more: rows.length > PAGE };
};

// Domaines présents dans le journal, pour le filtre
const listDomains = async () => {
  const { rows } = await pool.query("SELECT DISTINCT split_part(action, '.', 1) AS domain FROM audit_log ORDER BY 1");
  return rows.map((r) => r.domain);
};

module.exports = { listAudit, listDomains, person, userColumns };
