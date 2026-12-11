/**
 * Programme d'une prestation : passages (sets) dans l'ordre des horaires, en statique ou en déambulation.
 */
const SET_KINDS = Object.freeze([
  { key: "statique", label: "Statique" },
  { key: "deambulation", label: "Déambulation" },
]);
const SET_KIND_KEYS = SET_KINDS.map((k) => k.key);

const hhmm = (time) => (time ? time.slice(0, 5) : null);

const setsOf = async (db, eventId) => {
  const { rows } = await db.query(
    "SELECT start_time::text, end_time::text, kind, place FROM event_sets WHERE event_id = $1 ORDER BY start_time, id",
    [eventId]
  );
  return rows.map((r) => ({ startTime: hhmm(r.start_time), endTime: hhmm(r.end_time), kind: r.kind, place: r.place }));
};

// Remplace le programme ; la base refuse une fin avant le début
const replaceSets = async (db, eventId, sets) => {
  await db.query("DELETE FROM event_sets WHERE event_id = $1", [eventId]);
  for (const s of sets) {
    await db.query("INSERT INTO event_sets (event_id, start_time, end_time, kind, place) VALUES ($1, $2, $3, $4, $5)", [
      eventId,
      s.startTime,
      s.endTime || null,
      s.kind,
      s.place || null,
    ]);
  }
};

module.exports = { SET_KINDS, SET_KIND_KEYS, setsOf, replaceSets };
