/**
 * Démo des factures : le Marché de Noël, passé, est facturé deux jours après la prestation (le Téléthon, joué depuis,
 * reste à facturer depuis son devis). Une première facture,
 * à la mauvaise adresse, a été annulée le lendemain par un avoir ; la facture corrigée la remplace. Le cachet déjà
 * encaissé dans la trésorerie (après seedClaims) devient le paiement de la facture en cours.
 */
const year = new Date().getFullYear();
const number = (prefix, n) => `${prefix}-${year}-${String(n).padStart(4, "0")}`;

const seedInvoices = async (db) => {
  const { rows } = await db.query(
    `SELECT q.* FROM quotes q JOIN events e ON e.id = q.event_id
      WHERE q.status = 'accepte' AND e.title = 'Marché de Noël'`,
  );
  let n = 0;
  for (const [index, quote] of rows.entries()) {
    const id = await insertInvoice(db, quote, (n += 1));
    if (index > 0) continue;
    // La première, à la mauvaise adresse : annulée par un avoir, puis refaite
    await db.query(`UPDATE invoices SET status = 'annulee', cancel_reason = $2, cancelled_at = issued_on + 1 WHERE id = $1`, [
      id,
      "Erreur sur l'adresse de facturation",
    ]);
    await db.query(
      `INSERT INTO credit_notes (number, invoice_id, issued_on, reason)
       SELECT $1, id, cancelled_at::date, cancel_reason FROM invoices WHERE id = $2`,
      [number("A", 1), id],
    );
    await insertInvoice(db, quote, (n += 1), 1);
  }
  return n;
};

// Facture d'un devis, émise deux jours après la prestation (plus `later` jours)
const insertInvoice = async (db, quote, n, later = 0) => {
  const issued = `(${quote.event_day ? "$7::date" : "CURRENT_DATE"} + ${2 + later})`;
  const { rows: created } = await db.query(
    `INSERT INTO invoices (number, quote_id, client_id, contact_id, event_id, title, event_day, place, issued_on, due_on)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, ${issued}, ${issued} + 30) RETURNING id`,
    [number("F", n), quote.id, quote.client_id, quote.contact_id, quote.event_id, quote.title, quote.event_day, quote.place],
  );
  await db.query(
    `INSERT INTO invoice_lines (invoice_id, position, label, quantity, unit_price)
     SELECT $1, position, label, quantity, unit_price FROM quote_lines WHERE quote_id = $2`,
    [created[0].id, quote.id],
  );
  return created[0].id;
};

// Une fois la trésorerie remplie : les cachets encaissés des prestations facturées paient leur facture
const payDemoInvoices = async (db) => {
  await db.query(
    "UPDATE treasury_categories SET system_key = 'cachets' WHERE label = 'Cachets de prestations' AND kind = 'recette'",
  );
  const { rowCount } = await db.query(
    `UPDATE treasury_entries t SET invoice_id = i.id
       FROM invoices i, treasury_categories k
      WHERE t.event_id = i.event_id AND i.status = 'emise' AND t.kind = 'recette' AND t.category_id = k.id AND k.system_key = 'cachets'`,
  );
  return rowCount;
};

module.exports = { seedInvoices, payDemoInvoices };
