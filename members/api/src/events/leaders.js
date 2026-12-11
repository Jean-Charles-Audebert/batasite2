/**
 * Meneurs d'un événement : des membres (avec leur avatar) ou des noms libres, dans l'ordre choisi.
 */
const { HttpError } = require("../../../../shared/http");
const { displayName } = require("../auth/permissions");
const { avatarUrl } = require("../lib/avatars");

const toLeader = (row) =>
  row.user_id
    ? {
        userId: row.user_id,
        displayName: displayName(row),
        firstName: row.first_name,
        lastName: row.last_name,
        nickname: row.nickname,
        avatarPath: avatarUrl(row.avatar_path),
      }
    : { name: row.name };

// Meneurs de plusieurs événements : Map(eventId → liste)
const leadersOf = async (db, eventIds) => {
  const map = new Map(eventIds.map((id) => [id, []]));
  if (!eventIds.length) return map;
  const { rows } = await db.query(
    `SELECT l.event_id, l.user_id, l.name, u.first_name, u.last_name, u.nickname, u.avatar_path
       FROM event_leaders l LEFT JOIN users u ON u.id = l.user_id
      WHERE l.event_id = ANY($1) ORDER BY l.position, l.id`,
    [eventIds]
  );
  for (const r of rows) map.get(r.event_id).push(toLeader(r));
  return map;
};

// Remplace les meneurs d'un événement (liste ordonnée de { userId } ou { name })
const replaceLeaders = async (db, eventId, leaders) => {
  const userIds = leaders.filter((l) => l.userId).map((l) => l.userId);
  if (new Set(userIds).size !== userIds.length) throw new HttpError(400, "Un meneur est en double");
  if (userIds.length) {
    const { rows } = await db.query("SELECT count(*)::int AS n FROM users WHERE id = ANY($1) AND status = 'actif'", [userIds]);
    if (rows[0].n !== userIds.length) throw new HttpError(400, "Meneur inconnu ou inactif");
  }
  await db.query("DELETE FROM event_leaders WHERE event_id = $1", [eventId]);
  for (const [position, l] of leaders.entries()) {
    await db.query("INSERT INTO event_leaders (event_id, user_id, name, position) VALUES ($1, $2, $3, $4)", [
      eventId,
      l.userId || null,
      l.userId ? null : l.name,
      position,
    ]);
  }
};

module.exports = { leadersOf, replaceLeaders };
