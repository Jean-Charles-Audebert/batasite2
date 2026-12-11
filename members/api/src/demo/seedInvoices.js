/**
 * Démo des factures : le Marché de Noël, passé, est facturé deux jours après la prestation.
 */
const seedInvoices = async (db) => {
  const { rows } = await db.query(
    `SELECT q.* FROM quotes q JOIN events e ON e.id = q.event_id
      WHERE q.status = 'accepte' AND e.starts_at < now() ORDER BY e.starts_at`,
  );
  for (const [index, quote] of rows.entries()) {
    const issued = `(${quote.event_day ? "$7::date" : "CURRENT_DATE"} + 2)`;
    const { rows: created } = await db.query(
      `INSERT INTO invoices (number, quote_id, client_id, contact_id, event_id, title, event_day, place, issued_on, due_on)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, ${issued}, ${issued} + 30) RETURNING id`,
      [
        `F-${new Date().getFullYear()}-${String(index + 1).padStart(4, "0")}`,
        quote.id,
        quote.client_id,
        quote.contact_id,
        quote.event_id,
        quote.title,
        quote.event_day,
        quote.place,
      ],
    );
    await db.query(
      `INSERT INTO invoice_lines (invoice_id, position, label, quantity, unit_price)
       SELECT $1, position, label, quantity, unit_price FROM quote_lines WHERE quote_id = $2`,
      [created[0].id, quote.id],
    );
  }
  return rows.length;
};

module.exports = { seedInvoices };
