/**
 * Pièces sorties du stock : attributions pas encore rendues.
 * Retourne Map(pieceId -> Map(taille -> nombre)).
 */
const { pool } = require("../db/pool");

const outCounts = async (pieceIds, db = pool) => {
  const { rows } = await db.query(
    `SELECT piece_id, size, COUNT(*)::int AS n FROM costume_assignments
      WHERE piece_id = ANY($1) AND returned_on IS NULL GROUP BY piece_id, size`,
    [pieceIds],
  );
  const counts = new Map();
  for (const r of rows) {
    if (!counts.has(r.piece_id)) counts.set(r.piece_id, new Map());
    counts.get(r.piece_id).set(r.size, r.n);
  }
  return counts;
};

module.exports = { outCounts };
