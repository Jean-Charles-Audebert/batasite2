/**
 * Prêts ponctuels de costumes : à un membre ou à une personne extérieure, pour un événement ou non,
 * avec un motif et une date de retour prévue. Les pièces prêtées sortent du stock jusqu'au retour.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { displayName } = require("../auth/permissions");
const { audit } = require("../lib/audit");
const { normalizeSize } = require("../lib/sizes");
const { availableOf } = require("./usage");

const toLoan = (row, items) => ({
  id: row.id,
  borrower: row.borrower_user_id
    ? {
        userId: row.borrower_user_id,
        displayName: displayName({ nickname: row.nickname, first_name: row.first_name, last_name: row.last_name }),
      }
    : { userId: null, displayName: row.borrower_name },
  event: row.event_id ? { id: row.event_id, title: row.event_title, startsAt: row.event_starts_at } : null,
  reason: row.reason,
  lentOn: row.lent_on,
  dueOn: row.due_on,
  returnedOn: row.returned_on,
  overdue: !row.returned_on && row.overdue,
  items: items
    .filter((i) => i.loan_id === row.id)
    .map((i) => ({ pieceId: i.piece_id, piece: i.piece, collection: i.collection, size: i.size, quantity: i.quantity })),
});

// Prêts en cours (les plus urgents d'abord), ou tous avec `all` ; ceux d'un membre avec `userId`
const listLoans = async ({ all = false, ids = null, userId = null } = {}, db = pool) => {
  const { rows } = await db.query(
    `SELECT l.*, l.due_on < CURRENT_DATE AS overdue, u.first_name, u.last_name, u.nickname,
            e.title AS event_title, e.starts_at AS event_starts_at
       FROM costume_loans l
       LEFT JOIN users u ON u.id = l.borrower_user_id
       LEFT JOIN events e ON e.id = l.event_id
      WHERE ($1 OR l.returned_on IS NULL) AND ($2::int[] IS NULL OR l.id = ANY($2)) AND ($3::int IS NULL OR l.borrower_user_id = $3)
      ORDER BY l.returned_on IS NOT NULL, l.due_on, l.id`,
    [all, ids, userId],
  );
  const { rows: items } = await db.query(
    `SELECT i.loan_id, i.piece_id, i.size, i.quantity, p.name AS piece, c.name AS collection
       FROM costume_loan_items i JOIN costume_pieces p ON p.id = i.piece_id JOIN costume_collections c ON c.id = p.collection_id
      WHERE i.loan_id = ANY($1) ORDER BY c.name, p.name`,
    [rows.map((r) => r.id)],
  );
  return rows.map((r) => toLoan(r, items));
};

/**
 * Enregistre un prêt : emprunteur (membre actif ou nom), événement facultatif, motif, retour prévu,
 * pièces [{ pieceId, size, quantity }] dans la limite du stock disponible.
 */
const createLoan = (data, actor) =>
  withTransaction(async (db) => {
    if (data.userId) {
      const { rows } = await db.query("SELECT status FROM users WHERE id = $1", [data.userId]);
      if (rows[0]?.status !== "actif") throw new HttpError(400, "Membre introuvable ou inactif");
    }
    if (data.eventId) {
      const { rows } = await db.query("SELECT id FROM events WHERE id = $1", [data.eventId]);
      if (!rows.length) throw new HttpError(404, "Événement introuvable");
    }
    const { rows: pieces } = await db.query("SELECT id, name FROM costume_pieces WHERE id = ANY($1) FOR UPDATE", [
      data.items.map((i) => i.pieceId),
    ]);
    const { rows } = await db.query(
      `INSERT INTO costume_loans (borrower_user_id, borrower_name, event_id, reason, due_on, created_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [data.userId || null, data.userId ? null : data.borrowerName, data.eventId || null, data.reason, data.dueOn, actor.id],
    );
    const loanId = rows[0].id;
    for (const item of data.items) {
      const piece = pieces.find((p) => p.id === item.pieceId);
      if (!piece) throw new HttpError(404, "Pièce introuvable");
      const size = normalizeSize(item.size);
      const available = await availableOf(db, piece.id, size);
      if (available < item.quantity) {
        throw new HttpError(409, `« ${piece.name} » en taille ${size} : ${available} disponible(s) seulement`);
      }
      await db
        .query("INSERT INTO costume_loan_items (loan_id, piece_id, size, quantity) VALUES ($1, $2, $3, $4)", [
          loanId,
          piece.id,
          size,
          item.quantity,
        ])
        .catch((err) => {
          if (err.code === "23505") throw new HttpError(400, `« ${piece.name} » en taille ${size} figure deux fois`);
          throw err;
        });
    }
    await audit(db, { actorId: actor.id, action: "costume.loan", targetType: "costume_loan", targetId: loanId, details: data });
    return (await listLoans({ ids: [loanId] }, db))[0];
  });

const returnLoan = (id, actor) =>
  withTransaction(async (db) => {
    const { rows } = await db.query(
      "UPDATE costume_loans SET returned_on = GREATEST(CURRENT_DATE, lent_on) WHERE id = $1 AND returned_on IS NULL RETURNING id",
      [id],
    );
    if (!rows.length) throw new HttpError(409, "Prêt introuvable ou déjà rendu");
    await audit(db, { actorId: actor.id, action: "costume.loan.return", targetType: "costume_loan", targetId: id, details: {} });
    return (await listLoans({ all: true, ids: [id] }, db))[0];
  });

module.exports = { listLoans, createLoan, returnLoan };
