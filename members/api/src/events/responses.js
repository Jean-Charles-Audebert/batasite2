/**
 * Réponses des membres aux événements : présent ou absent, avec le pupitre joué.
 * Pour une prestation, un présent peut accompagner sans jouer ; les membres peuvent aussi
 * inscrire des invités extérieurs, comptés avec les accompagnants.
 * Tout est visible de tous (qui vient, qui ne vient pas, sur quel pupitre).
 */
const { HttpError } = require("../../../../shared/http");
const { displayName, hasPermission } = require("../auth/permissions");
const { avatarUrl } = require("../lib/avatars");
const { PUPITRE_KEYS } = require("../lib/pupitres");
const { audit } = require("../lib/audit");

// Pupitre habituel d'un membre : celui de son instrument principal, sinon son rattachement
const MEMBER_PUPITRE = `coalesce(
  (SELECT i.pupitre FROM instrument_assignments a JOIN instruments i ON i.id = a.instrument_id
    WHERE a.user_id = u.id AND a.end_date IS NULL AND a.is_primary LIMIT 1),
  u.pupitre)`;

// Résumé pour l'agenda : nombre de présents (accompagnants compris) et d'absents, et ma réponse.
// Map(eventId → résumé)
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
  accompanies: r.accompanies,
  comment: r.comment,
});

const guestsOf = async (db, eventId) => {
  const { rows } = await db.query(
    `SELECT g.id, g.name, g.added_by, u.first_name, u.last_name, u.nickname
       FROM event_guests g JOIN users u ON u.id = g.added_by WHERE g.event_id = $1 ORDER BY g.id`,
    [eventId]
  );
  return rows.map((r) => ({ id: r.id, name: r.name, addedBy: { id: r.added_by, displayName: displayName(r) } }));
};

// Détail : présents et absents, comptes par pupitre, ma réponse et mon pupitre habituel
const responsesOf = async (db, eventId, viewerId) => {
  const { rows } = await db.query(
    `SELECT r.user_id, r.answer, r.pupitre, r.accompanies, r.comment, u.first_name, u.last_name, u.nickname, u.avatar_path
       FROM event_responses r JOIN users u ON u.id = r.user_id
      WHERE r.event_id = $1 ORDER BY lower(coalesce(u.nickname, u.first_name)), u.last_name`,
    [eventId]
  );
  const present = rows.filter((r) => r.answer === "present" && !r.accompanies).map(toPerson);
  const byPupitre = Object.fromEntries(PUPITRE_KEYS.map((k) => [k, present.filter((p) => p.pupitre === k).length]));
  const mine = rows.find((r) => r.user_id === viewerId);
  const { rows: me } = await db.query(`SELECT ${MEMBER_PUPITRE} AS pupitre FROM users u WHERE u.id = $1`, [viewerId]);
  return {
    present,
    accompanists: rows.filter((r) => r.accompanies).map(toPerson),
    guests: await guestsOf(db, eventId),
    absent: rows.filter((r) => r.answer === "absent").map(toPerson),
    byPupitre,
    mine: mine ? { answer: mine.answer, pupitre: mine.pupitre, accompanies: mine.accompanies, comment: mine.comment } : null,
    myPupitre: me[0]?.pupitre || null,
  };
};

// Un membre ne répond (ou ne retire sa réponse) que pour un événement à venir et non annulé
const checkOpen = (event) => {
  if (event.status === "annule") throw new HttpError(409, "Cet événement est annulé");
  if (event.status === "sans_suite") throw new HttpError(409, "Cet événement est classé sans suite");
  if (new Date(event.endsAt || event.startsAt) < new Date()) throw new HttpError(409, "Cet événement est passé");
  if (event.locksAt && event.locksAt <= new Date()) {
    throw new HttpError(409, "Les réponses sont closes pour cette prestation : contactez son meneur pour toute modification");
  }
};

// Enregistre une réponse ; keepComment : une correction garde le commentaire du membre
const saveResponse = async (db, event, userId, { answer, pupitre, accompanies, comment }, keepComment = false) => {
  const accompanying = answer === "present" && event.kind === "prestation" && Boolean(accompanies);
  const plays = answer === "present" && ["repetition", "prestation"].includes(event.kind) && !accompanying;
  const played = plays ? pupitre || null : null;
  await db.query(
    `INSERT INTO event_responses (event_id, user_id, answer, pupitre, accompanies, comment)
     VALUES ($1, $2, $3, coalesce($4, CASE WHEN $6 THEN (SELECT ${MEMBER_PUPITRE} FROM users u WHERE u.id = $2) END), $7, $5)
     ON CONFLICT (event_id, user_id)
     DO UPDATE SET answer = EXCLUDED.answer, pupitre = EXCLUDED.pupitre, accompanies = EXCLUDED.accompanies,
                   comment = CASE WHEN $8 THEN event_responses.comment ELSE EXCLUDED.comment END, updated_at = now()`,
    [event.id, userId, answer, played, comment || null, plays, accompanying, keepComment]
  );
};

const respond = async (db, event, userId, data) => {
  checkOpen(event);
  await saveResponse(db, event, userId, data);
};

/**
 * Correction par un meneur ou le bureau, sans faire l'appel : à tout moment, même après l'événement
 * ou le verrou de J-14, pour n'importe quel membre actif. answer null efface la réponse.
 */
const correctResponse = async (db, event, userId, data, actor) => {
  if (event.status === "annule" || event.status === "sans_suite") throw new HttpError(409, "Cet événement n'a pas eu lieu");
  const { rows } = await db.query("SELECT 1 FROM users WHERE id = $1 AND status = 'actif'", [userId]);
  if (!rows.length) throw new HttpError(404, "Membre introuvable");
  if (data.answer) await saveResponse(db, event, userId, data, true);
  else await db.query("DELETE FROM event_responses WHERE event_id = $1 AND user_id = $2", [event.id, userId]);
  await audit(db, { actorId: actor.id, action: "event.attendance", targetType: "event", targetId: event.id, details: { userId, ...data } });
};

const withdraw = async (db, event, userId) => {
  checkOpen(event);
  await db.query("DELETE FROM event_responses WHERE event_id = $1 AND user_id = $2", [event.id, userId]);
};

// Invités extérieurs : ajoutés par un membre à une prestation à venir ; retirés par lui ou un responsable
const addGuest = async (db, event, member, name) => {
  checkOpen(event);
  if (event.kind !== "prestation") throw new HttpError(409, "Les invités ne concernent que les prestations");
  await db.query("INSERT INTO event_guests (event_id, name, added_by) VALUES ($1, $2, $3)", [event.id, name, member.id]);
};

const removeGuest = async (db, event, member, guestId) => {
  checkOpen(event);
  const { rows } = await db.query("SELECT added_by FROM event_guests WHERE id = $1 AND event_id = $2", [guestId, event.id]);
  if (!rows.length) throw new HttpError(404, "Invité introuvable");
  if (rows[0].added_by !== member.id && !hasPermission(member, "events.manage")) {
    throw new HttpError(403, "Seul le membre qui l'a inscrit, un meneur ou le bureau peut retirer cet invité");
  }
  await db.query("DELETE FROM event_guests WHERE id = $1", [guestId]);
};

module.exports = { summariesOf, responsesOf, respond, withdraw, correctResponse, addGuest, removeGuest };
