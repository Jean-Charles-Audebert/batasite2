/**
 * Répétitions régulières : un modèle génère une séance par semaine sur sa période.
 *
 * Modifier le modèle met à jour les séances à venir qui suivaient encore l'ancienne valeur :
 * une séance modifiée à la main (autre lieu, autre horaire) garde sa particularité.
 * Raccourcir la période supprime les séances à venir au-delà ; l'allonger en ajoute.
 * Pour sauter une séance, on l'annule (une séance supprimée serait recréée à la prochaine modification).
 */
const { HttpError } = require("../../../../shared/http");
const { config } = require("../config");
const { pool, withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");

const TZ = config.timeZone;
const localDate = (column) => `(${column} AT TIME ZONE '${TZ}')::date`;
const localTime = (column) => `(${column} AT TIME ZONE '${TZ}')::time`;
const at = (date, time) => `((${date})::date + ${time}) AT TIME ZONE '${TZ}'`;

const toSeries = (row) => ({
  id: row.id,
  title: row.title,
  weekday: row.weekday,
  startTime: row.start_time.slice(0, 5),
  endTime: row.end_time.slice(0, 5),
  venue: row.venue_id ? { id: row.venue_id, name: row.venue_name } : null,
  startsOn: row.starts_on,
  endsOn: row.ends_on,
  upcoming: row.upcoming,
});

const SELECT = `
  SELECT s.id, s.title, s.weekday, s.start_time::text, s.end_time::text, s.venue_id,
         to_char(s.starts_on, 'YYYY-MM-DD') AS starts_on, to_char(s.ends_on, 'YYYY-MM-DD') AS ends_on,
         v.name AS venue_name,
         (SELECT count(*)::int FROM events e WHERE e.series_id = s.id AND e.starts_at >= now()) AS upcoming
    FROM event_series s LEFT JOIN venues v ON v.id = s.venue_id`;

// Séries en cours (non terminées), puis les plus récentes
const listSeries = async () => {
  const { rows } = await pool.query(`${SELECT} ORDER BY s.ends_on < CURRENT_DATE, s.weekday, s.start_time`);
  return rows.map(toSeries);
};

const getSeries = async (db, id) => {
  const { rows } = await db.query(`${SELECT} WHERE s.id = $1`, [id]);
  if (!rows.length) throw new HttpError(404, "Série introuvable");
  return toSeries(rows[0]);
};

// Crée les séances manquantes de la série, du jour donné à la fin de la période
const generate = (db, seriesId, from, actorId) =>
  db.query(
    `INSERT INTO events (kind, title, starts_at, ends_at, venue_id, series_id, created_by)
     SELECT 'repetition', s.title, ${at("d", "s.start_time")}, ${at("d", "s.end_time")}, s.venue_id, s.id, $3
       FROM event_series s, generate_series(GREATEST($2::date, s.starts_on), s.ends_on, interval '1 day') AS d
      WHERE s.id = $1 AND extract(isodow FROM d) = s.weekday
        AND NOT EXISTS (SELECT 1 FROM events e WHERE e.series_id = s.id AND ${localDate("e.starts_at")} = d::date)`,
    [seriesId, from, actorId]
  );

const today = (db) => db.query(`SELECT (now() AT TIME ZONE '${TZ}')::date::text AS d`).then((r) => r.rows[0].d);

const createSeries = (data, actor) =>
  withTransaction(async (db) => {
    const { rows } = await db.query(
      `INSERT INTO event_series (title, weekday, start_time, end_time, venue_id, starts_on, ends_on)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [data.title, data.weekday, data.startTime, data.endTime, data.venueId, data.startsOn, data.endsOn]
    );
    const id = rows[0].id;
    const { rowCount } = await generate(db, id, data.startsOn, actor.id);
    await audit(db, { actorId: actor.id, action: "series.create", targetType: "series", targetId: id, details: { sessions: rowCount } });
    return { series: await getSeries(db, id), created: rowCount };
  });

// Séances à venir de la série encore alignées sur l'ancienne valeur d'un champ
const FUTURE = "series_id = $1 AND starts_at >= now()";

const updateSeries = (id, changes, actor) =>
  withTransaction(async (db) => {
    const old = await getSeries(db, id);
    const next = { ...old, venueId: old.venue?.id ?? null, ...changes };
    if (next.endTime <= next.startTime) throw new HttpError(400, "La fin doit suivre le début");
    if (next.endsOn < old.startsOn) throw new HttpError(400, "La série ne peut pas finir avant d'avoir commencé");

    await db.query(
      `UPDATE event_series SET title = $2, start_time = $3, end_time = $4, venue_id = $5, ends_on = $6 WHERE id = $1`,
      [id, next.title, next.startTime, next.endTime, next.venueId, next.endsOn]
    );
    await db.query(`UPDATE events SET title = $2 WHERE ${FUTURE} AND title = $3`, [id, next.title, old.title]);
    await db.query(`UPDATE events SET venue_id = $2 WHERE ${FUTURE} AND place IS NULL AND venue_id IS NOT DISTINCT FROM $3`, [
      id,
      next.venueId,
      old.venue?.id ?? null,
    ]);
    // Début et fin changés ensemble, pour ne jamais avoir une fin avant le début
    await db
      .query(
        `UPDATE events
            SET starts_at = CASE WHEN ${localTime("starts_at")} = $3::time THEN ${at(localDate("starts_at"), "$2::time")} ELSE starts_at END,
                ends_at = CASE WHEN ${localTime("ends_at")} = $5::time THEN ${at(localDate("starts_at"), "$4::time")} ELSE ends_at END
          WHERE ${FUTURE}`,
        [id, next.startTime, old.startTime, next.endTime, old.endTime]
      )
      .catch((err) => {
        if (err.code === "23514") throw new HttpError(409, "Une séance modifiée à la main finirait avant de commencer : corrigez-la d'abord");
        throw err;
      });
    // Période raccourcie : séances à venir au-delà supprimées ; allongée : séances ajoutées
    await db.query(`DELETE FROM events WHERE ${FUTURE} AND ${localDate("starts_at")} > $2::date`, [id, next.endsOn]);
    await generate(db, id, await today(db), actor.id);

    await audit(db, { actorId: actor.id, action: "series.update", targetType: "series", targetId: id, details: changes });
    return getSeries(db, id);
  });

module.exports = { listSeries, createSeries, updateSeries, generate };
