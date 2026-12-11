/**
 * Démo des factures : le Marché de Noël, passé, est facturé deux jours après la prestation ; le cachet déjà encaissé
 * dans la trésorerie (après seedClaims) devient le paiement de la facture.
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

// Une fois la trésorerie remplie : les cachets encaissés des prestations facturées paient leur facture
const payDemoInvoices = async (db) => {
  await db.query(
    "UPDATE treasury_categories SET system_key = 'cachets' WHERE label = 'Cachets de prestations' AND kind = 'recette'",
  );
  const { rowCount } = await db.query(
    `UPDATE treasury_entries t SET invoice_id = i.id
       FROM invoices i, treasury_categories k
      WHERE t.event_id = i.event_id AND t.kind = 'recette' AND t.category_id = k.id AND k.system_key = 'cachets'`,
  );
  return rowCount;
};

module.exports = { seedInvoices, payDemoInvoices };
