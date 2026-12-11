/**
 * Statistiques de présence de la saison en cours, sur les événements passés et confirmés :
 *  - par membre : présences, absences et non-réponses, par catégorie (chaque série de répétitions,
 *    répétitions hors série, prestations, autres) ;
 *  - pour le groupe : événements tenus et annulés, présents en moyenne, et par pupitre ;
 *  - classement des adhérents de la saison, des plus présents aux moins présents (répétitions et prestations).
 * Les événements proposés par les membres n'y figurent pas. Une présence compte qu'on joue ou qu'on accompagne ; les réponses corrigées par les responsables font foi.
 */
const { config } = require("../config");
const { pool } = require("../db/pool");
const { PUPITRES } = require("../lib/pupitres");
const { displayName } = require("../auth/permissions");
const { avatarUrl } = require("../lib/avatars");

const KIND_LABELS = { repetition: "Répétitions hors série", prestation: "Prestations", autre: "Autres événements" };

// Événements de la saison en cours ; $1 : fuseau horaire de l'association
const SEASON_EVENTS = `
  SELECT e.*, s.title AS series_title, se.label AS season
    FROM events e
    JOIN seasons se ON se.is_current AND (e.starts_at AT TIME ZONE $1)::date BETWEEN se.start_date AND se.end_date
    LEFT JOIN event_series s ON s.id = e.series_id
   WHERE e.kind <> 'membre'`;
// Événement tenu : confirmé et passé
const HELD = "h.status = 'confirme' AND coalesce(h.ends_at, h.starts_at) < now()";

// Catégorie d'un événement : une série de répétitions, ou son type
const category = (row) => ({
  key: row.series_id ? `serie-${row.series_id}` : row.kind,
  label: row.series_id ? row.series_title : KIND_LABELS[row.kind],
});
const ORDER = (key) => (key.startsWith("serie-") ? 0 : { repetition: 1, prestation: 2, autre: 3 }[key]);
const byOrder = (a, b) => ORDER(a.key) - ORDER(b.key) || a.label.localeCompare(b.label, "fr");

const currentSeason = async () => {
  const { rows } = await pool.query("SELECT label FROM seasons WHERE is_current");
  return rows[0]?.label || null;
};

const memberStats = async (userId) => {
  const { rows } = await pool.query(
    `SELECT h.kind, h.series_id, h.series_title, count(*)::int AS held,
            count(r.answer) FILTER (WHERE r.answer = 'present')::int AS present,
            count(r.answer) FILTER (WHERE r.answer = 'absent')::int AS absent
       FROM (${SEASON_EVENTS}) h
       LEFT JOIN event_responses r ON r.event_id = h.id AND r.user_id = $2
      WHERE ${HELD}
      GROUP BY h.kind, h.series_id, h.series_title`,
    [config.timeZone, userId]
  );
  return {
    season: await currentSeason(),
    categories: rows
      .map((r) => ({ ...category(r), held: r.held, present: r.present, absent: r.absent, unanswered: r.held - r.present - r.absent }))
      .sort(byOrder),
  };
};

const seasonStats = async () => {
  const { rows: events } = await pool.query(
    `SELECT h.id, h.kind, h.series_id, h.series_title, h.status, coalesce(h.ends_at, h.starts_at) < now() AS past,
            count(r.answer) FILTER (WHERE r.answer = 'present')::int AS present
       FROM (${SEASON_EVENTS}) h
       LEFT JOIN event_responses r ON r.event_id = h.id
      GROUP BY h.id, h.kind, h.series_id, h.series_title, h.status, h.ends_at, h.starts_at`,
    [config.timeZone]
  );
  const { rows: pupitres } = await pool.query(
    `SELECT h.kind, r.pupitre, count(*)::int AS presences
       FROM (${SEASON_EVENTS}) h
       JOIN event_responses r ON r.event_id = h.id AND r.answer = 'present' AND r.pupitre IS NOT NULL
      WHERE ${HELD} AND h.kind IN ('repetition', 'prestation')
      GROUP BY h.kind, r.pupitre`,
    [config.timeZone]
  );

  const categories = new Map();
  for (const e of events) {
    const c = category(e);
    const entry = categories.get(c.key) || { ...c, held: 0, cancelled: 0, presences: 0 };
    if (e.status === "annule") entry.cancelled += 1;
    if (e.status === "confirme" && e.past) {
      entry.held += 1;
      entry.presences += e.present;
    }
    categories.set(c.key, entry);
  }
  const heldOf = (kind) => events.filter((e) => e.kind === kind && e.status === "confirme" && e.past).length;
  const average = (n, held) => (held ? Math.round((n / held) * 10) / 10 : null);
  const perPupitre = (kind) =>
    PUPITRES.map((p) => ({
      key: p.key,
      label: p.label,
      average: average(pupitres.find((r) => r.kind === kind && r.pupitre === p.key)?.presences || 0, heldOf(kind)),
    }));

  return {
    season: await currentSeason(),
    categories: [...categories.values()]
      .filter((c) => c.held || c.cancelled)
      .map(({ presences, ...c }) => ({ ...c, averagePresent: average(presences, c.held) }))
      .sort(byOrder),
    pupitres: { repetition: perPupitre("repetition"), prestation: perPupitre("prestation") },
  };
};

const share = (n, total) => (total ? Math.round((n / total) * 100) : 0);

/**
 * Les `limit` adhérents de la saison les plus présents et les `limit` moins présents, aux répétitions et
 * prestations tenues ; les deux listes ne se recouvrent pas quand il y a peu d'adhérents.
 */
const ranking = async (limit) => {
  const { rows } = await pool.query(
    `WITH held AS (SELECT h.id, h.kind FROM (${SEASON_EVENTS}) h WHERE ${HELD} AND h.kind IN ('repetition', 'prestation'))
     SELECT u.id, u.first_name, u.last_name, u.nickname, u.avatar_path,
            count(r.event_id) FILTER (WHERE held.kind = 'repetition')::int AS repetitions,
            count(r.event_id) FILTER (WHERE held.kind = 'prestation')::int AS prestations
       FROM users u
       JOIN memberships m ON m.user_id = u.id JOIN seasons s ON s.id = m.season_id AND s.is_current
       LEFT JOIN event_responses r ON r.user_id = u.id AND r.answer = 'present'
       LEFT JOIN held ON held.id = r.event_id
      WHERE u.status = 'actif'
      GROUP BY u.id`,
    [config.timeZone],
  );
  const { rows: held } = await pool.query(
    `SELECT count(*) FILTER (WHERE h.kind = 'repetition')::int AS repetitions,
            count(*) FILTER (WHERE h.kind = 'prestation')::int AS prestations
       FROM (${SEASON_EVENTS}) h WHERE ${HELD}`,
    [config.timeZone],
  );
  const total = held[0].repetitions + held[0].prestations;
  const members = rows
    .map((u) => ({
      id: u.id,
      name: displayName(u),
      nickname: u.nickname,
      firstName: u.first_name,
      lastName: u.last_name,
      avatarPath: avatarUrl(u.avatar_path),
      repetitions: u.repetitions,
      prestations: u.prestations,
      rate: share(u.repetitions + u.prestations, total),
    }))
    .sort((a, b) => b.rate - a.rate || b.prestations - a.prestations || a.name.localeCompare(b.name, "fr"));
  const top = members.slice(0, limit);
  return {
    season: await currentSeason(),
    held: held[0],
    members: members.length,
    top,
    bottom: members.slice(Math.max(top.length, members.length - limit)).reverse(),
  };
};

module.exports = { memberStats, seasonStats, ranking };
