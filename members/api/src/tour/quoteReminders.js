/**
 * Relances des devis : datées, avec une note ; cochées quand elles sont faites. La liste « à faire » regroupe
 * celles dont la date est arrivée, tous devis confondus.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");
const { displayName } = require("../auth/permissions");

const toReminder = (r) => ({
  id: r.id,
  dueOn: r.due_day,
  note: r.note,
  doneAt: r.done_at,
  doneBy: r.done_by ? displayName(r) : null,
});

const SELECT = `
  SELECT r.*, to_char(r.due_on, 'YYYY-MM-DD') AS due_day, u.first_name, u.last_name, u.nickname
    FROM quote_reminders r LEFT JOIN users u ON u.id = r.done_by`;

const remindersOf = async (db, quoteId) => {
  const { rows } = await db.query(`${SELECT} WHERE r.quote_id = $1 ORDER BY r.due_on, r.id`, [quoteId]);
  return rows.map(toReminder);
};

const planReminder = (db, quoteId, inDays, note) =>
  db.query("INSERT INTO quote_reminders (quote_id, due_on, note) VALUES ($1, CURRENT_DATE + $2::int, $3)", [
    quoteId,
    inDays,
    note,
  ]);

/** Relances à faire aujourd'hui ou en retard, avec leur devis. */
const dueReminders = async () => {
  const { rows } = await pool.query(
    `SELECT r.id, to_char(r.due_on, 'YYYY-MM-DD') AS due_day, r.note, q.id AS quote_id, q.number, q.title, c.name AS client
       FROM quote_reminders r JOIN quotes q ON q.id = r.quote_id JOIN clients c ON c.id = q.client_id
      WHERE r.done_at IS NULL AND r.due_on <= CURRENT_DATE
      ORDER BY r.due_on, r.id`,
  );
  return rows.map((r) => ({
    id: r.id,
    dueOn: r.due_day,
    note: r.note,
    quote: { id: r.quote_id, number: r.number, title: r.title, client: r.client },
  }));
};

const addReminder = (quoteId, { dueOn, note }, actor) =>
  withTransaction(async (db) => {
    const { rows } = await db.query("SELECT id FROM quotes WHERE id = $1", [quoteId]);
    if (!rows.length) throw new HttpError(404, "Devis introuvable");
    await db.query("INSERT INTO quote_reminders (quote_id, due_on, note) VALUES ($1, $2, $3)", [quoteId, dueOn, note || null]);
    await audit(db, {
      actorId: actor.id,
      action: "quote.reminder.add",
      targetType: "quote",
      targetId: quoteId,
      details: { dueOn },
    });
  });

// Fait (done = true) ou de nouveau à faire
const markReminder = (quoteId, id, done, actor) =>
  withTransaction(async (db) => {
    const { rowCount } = await db.query(
      `UPDATE quote_reminders SET done_at = ${done ? "now()" : "NULL"}, done_by = $1 WHERE id = $2 AND quote_id = $3`,
      [done ? actor.id : null, id, quoteId],
    );
    if (!rowCount) throw new HttpError(404, "Relance introuvable");
  });

const removeReminder = (quoteId, id, actor) =>
  withTransaction(async (db) => {
    const { rowCount } = await db.query("DELETE FROM quote_reminders WHERE id = $1 AND quote_id = $2", [id, quoteId]);
    if (!rowCount) throw new HttpError(404, "Relance introuvable");
    await audit(db, {
      actorId: actor.id,
      action: "quote.reminder.remove",
      targetType: "quote",
      targetId: quoteId,
      details: { reminderId: id },
    });
  });

module.exports = { remindersOf, planReminder, dueReminders, addReminder, markReminder, removeReminder };
