/**
 * Devis et facture de chaque prestation : le plus récent qui compte (un devis refusé ou une facture annulée ne
 * passent qu'à défaut d'autre), avec le reste dû de la facture.
 */
const { pool } = require("../db/pool");
const { STATUSES } = require("./quoteStatuses");

const round = (n) => Math.round(Number(n) * 100) / 100;

// eventIds -> Map(eventId -> { quote, invoice })
const documentsOf = async (eventIds, db = pool) => {
  const [{ rows: quotes }, { rows: invoices }] = await Promise.all([
    db.query(
      `SELECT DISTINCT ON (event_id) event_id, id, number, status FROM quotes
        WHERE event_id = ANY($1::int[]) ORDER BY event_id, status = 'refuse', id DESC`,
      [eventIds],
    ),
    db.query(
      `SELECT DISTINCT ON (i.event_id) i.event_id, i.id, i.number, i.status, i.due_on < CURRENT_DATE AS past_due,
              (SELECT coalesce(sum(quantity * unit_price), 0) FROM invoice_lines WHERE invoice_id = i.id) AS total,
              (SELECT coalesce(sum(amount), 0) FROM treasury_entries WHERE invoice_id = i.id AND status = 'reglee') AS paid
         FROM invoices i WHERE i.event_id = ANY($1::int[]) ORDER BY i.event_id, i.status = 'annulee', i.id DESC`,
      [eventIds],
    ),
  ]);
  const documents = new Map(eventIds.map((id) => [id, { quote: null, invoice: null }]));
  for (const q of quotes) {
    documents.get(q.event_id).quote = {
      id: q.id,
      number: q.number,
      status: q.status,
      statusLabel: STATUSES.find((s) => s.key === q.status).label,
    };
  }
  for (const i of invoices) {
    const remaining = round(i.total - i.paid);
    documents.get(i.event_id).invoice = {
      id: i.id,
      number: i.number,
      status: i.status,
      total: round(i.total),
      paid: round(i.paid),
      remaining,
      overdue: i.status === "emise" && remaining > 0 && i.past_due,
    };
  }
  return documents;
};

module.exports = { documentsOf };
