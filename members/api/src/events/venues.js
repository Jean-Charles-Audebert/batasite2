/**
 * Lieux habituels de l'association (salles de répétition…). Un lieu archivé n'est plus proposé,
 * mais reste affiché sur les événements qui l'utilisent.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");
const { expandPosition, positionOf } = require("../lib/position");

const toVenue = (row) => ({
  id: row.id,
  name: row.name,
  address: row.address,
  position: positionOf(row.latitude, row.longitude),
  archived: row.archived,
});

const listVenues = async () => {
  const { rows } = await pool.query("SELECT * FROM venues ORDER BY archived, lower(name)");
  return rows.map(toVenue);
};

const uniqueName = (err) => {
  if (err.code === "23505") throw new HttpError(409, "Un lieu porte déjà ce nom");
  throw err;
};

const createVenue = (input, actor) =>
  withTransaction(async (db) => {
    const data = expandPosition(input);
    const { rows } = await db
      .query("INSERT INTO venues (name, address, latitude, longitude) VALUES ($1, $2, $3, $4) RETURNING *", [
        data.name,
        data.address,
        data.latitude ?? null,
        data.longitude ?? null,
      ])
      .catch(uniqueName);
    await audit(db, { actorId: actor.id, action: "venue.create", targetType: "venue", targetId: rows[0].id });
    return toVenue(rows[0]);
  });

const updateVenue = (id, input, actor) =>
  withTransaction(async (db) => {
    const changes = expandPosition(input);
    const { rows } = await db
      .query(
        `UPDATE venues SET name = COALESCE($2, name),
                address = CASE WHEN $3 THEN $4 ELSE address END,
                archived = COALESCE($5, archived),
                latitude = CASE WHEN $6 THEN $7 ELSE latitude END,
                longitude = CASE WHEN $6 THEN $8 ELSE longitude END
          WHERE id = $1 RETURNING *`,
        [
          id,
          changes.name ?? null,
          "address" in changes,
          changes.address ?? null,
          changes.archived ?? null,
          "latitude" in changes,
          changes.latitude ?? null,
          changes.longitude ?? null,
        ]
      )
      .catch(uniqueName);
    if (!rows.length) throw new HttpError(404, "Lieu introuvable");
    await audit(db, { actorId: actor.id, action: "venue.update", targetType: "venue", targetId: id, details: changes });
    return toVenue(rows[0]);
  });

module.exports = { listVenues, createVenue, updateVenue };
