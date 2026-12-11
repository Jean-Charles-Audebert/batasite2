/**
 * Réponses des membres aux événements : présent ou absent, avec le pupitre joué.
 * Tout est visible de tous (qui vient, qui ne vient pas, sur quel pupitre).
 */
const { HttpError } = require("../../../../shared/http");
const { displayName } = require("../auth/permissions");
const { avatarUrl } = require("../lib/avatars");
const { PUPITRE_KEYS } = require("../lib/pupitres");

// Pupitre habituel d'un membre : celui de son instrument principal, sinon son rattachement
const MEMBER_PUPITRE = `coalesce(
  (SELECT i.pupitre FROM instrument_assignments a JOIN instruments i ON i.id = a.instrument_id
    WHERE a.user_id = u.id AND a.end_date IS NULL AND a.is_primary LIMIT 1),
  u.pupitre)`;

// Résumé pour l'agenda : nombre de présents et d'absents, et ma réponse. Map(eventId → résumé)
const summariesOf = async (db, eventIds, viewerId) => {
  const map = new Map(eventIds.map((id) => [id, { present: 0, absent: 0, mine: null }]));
  if (!eventIds.length) return map;
  const { rows } = await db.query(
    `SELECT event_id, answer, count(*)::int AS n, bool_or(user_id = $2) AS mine
       FROM event_responses WHERE event_id = ANY($1) GROUP BY event_id, answer`,
    [eventIds, viewerId]
  );
  for (const r of rows) {
    const s = map.get(r.event_id);
    s[r.answer] = r.n;
    if (r.mine) s.mine = r.answer;
  }
  return map;
};

const toPerson = (r) => ({
  userId: r.user_id,
  displayName: displayName(r),
  firstName: r.first_name,
  lastName: r.last_name,
  nickname: r.nickname,
  avatarPath: avatarUrl(r.avatar_path),
  pupitre: r.pupitre,
  comment: r.comment,
});

// Détail : présents et absents, comptes par pupitre, ma réponse et mon pupitre habituel
const responsesOf = async (db, eventId, viewerId) => {
  const { rows } = await db.query(
    `SELECT r.user_id, r.answer, r.pupitre, r.comment, u.first_name, u.last_name, u.nickname, u.avatar_path
       FROM event_responses r JOIN users u ON u.id = r.user_id
      WHERE r.event_id = $1 ORDER BY lower(coalesce(u.nickname, u.first_name)), u.last_name`,
    [eventId]
  );
  const present = rows.filter((r) => r.answer === "present").map(toPerson);
  const byPupitre = Object.fromEntries(PUPITRE_KEYS.map((k) => [k, present.filter((p) => p.pupitre === k).length]));
  const mine = rows.find((r) => r.user_id === viewerId);
  const { rows: me } = await db.query(`SELECT ${MEMBER_PUPITRE} AS pupitre FROM users u WHERE u.id = $1`, [viewerId]);
  return {
    present,
    absent: rows.filter((r) => r.answer === "absent").map(toPerson),
    byPupitre,
    mine: mine ? { answer: mine.answer, pupitre: mine.pupitre, comment: mine.comment } : null,
    myPupitre: me[0]?.pupitre || null,
  };
};

// Un membre ne répond (ou ne retire sa réponse) que pour un événement à venir et non annulé
const checkOpen = (event) => {
  if (event.status === "annule") throw new HttpError(409, "Cet événement est annulé");
  if (new Date(event.endsAt || event.startsAt) < new Date()) throw new HttpError(409, "Cet événement est passé");
};

const respond = async (db, event, userId, { answer, pupitre, comment }) => {
  checkOpen(event);
  const played = answer === "present" && event.kind !== "autre" ? pupitre || null : null;
  await db.query(
    `INSERT INTO event_responses (event_id, user_id, answer, pupitre, comment)
     VALUES ($1, $2, $3, coalesce($4, CASE WHEN $3 = 'present' AND $6 THEN (SELECT ${MEMBER_PUPITRE} FROM users u WHERE u.id = $2) END), $5)
     ON CONFLICT (event_id, user_id)
     DO UPDATE SET answer = EXCLUDED.answer, pupitre = EXCLUDED.pupitre, comment = EXCLUDED.comment, updated_at = now()`,
    [event.id, userId, answer, played, comment || null, event.kind !== "autre"]
  );
};

const withdraw = async (db, event, userId) => {
  checkOpen(event);
  await db.query("DELETE FROM event_responses WHERE event_id = $1 AND user_id = $2", [event.id, userId]);
};

module.exports = { summariesOf, responsesOf, respond, withdraw };
