/**
 * Pièces sorties du stock : attributions pas encore rendues et prêts en cours.
 */
const { pool } = require("../db/pool");

const OUT = `
  SELECT piece_id, size, 1 AS n FROM costume_assignments WHERE returned_on IS NULL
  UNION ALL
  SELECT i.piece_id, i.size, i.quantity FROM costume_loan_items i JOIN costume_loans l ON l.id = i.loan_id WHERE l.returned_on IS NULL`;

// Map(pieceId -> Map(taille -> nombre sorti))
const outCounts = async (pieceIds, db = pool) => {
  const { rows } = await db.query(
    `SELECT piece_id, size, SUM(n)::int AS n FROM (${OUT}) o WHERE piece_id = ANY($1) GROUP BY piece_id, size`,
    [pieceIds],
  );
  const counts = new Map();
  for (const r of rows) {
    if (!counts.has(r.piece_id)) counts.set(r.piece_id, new Map());
    counts.get(r.piece_id).set(r.size, r.n);
  }
  return counts;
};

// Nombre encore disponible d'une pièce dans une taille (stock moins sorties)
const availableOf = async (db, pieceId, size) => {
  const { rows } = await db.query(
    `SELECT COALESCE((SELECT quantity FROM costume_stock WHERE piece_id = $1 AND size = $2), 0)
          - COALESCE((SELECT SUM(n) FROM (${OUT}) o WHERE piece_id = $1 AND size = $2), 0) AS available`,
    [pieceId, size],
  );
  return Number(rows[0].available);
};

module.exports = { outCounts, availableOf };
