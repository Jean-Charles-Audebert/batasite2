/**
 * Paiements des factures : chacun est une recette réglée de la trésorerie (catégorie « Cachets de prestations »),
 * sur le compte et avec le mode de paiement choisis, rattachée à la facture et à sa prestation. Les paiements
 * partiels sont admis, sans dépasser le reste dû. La trésorerie les enregistre et les supprime ici seulement.
 */
const { HttpError } = require("../../../../shared/http");
const { withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");
const { accountForPayment } = require("../treasury/accounts");
const { fiscalYearOf } = require("../treasury/fiscalYear");

const round = (n) => Math.round(Number(n) * 100) / 100;

const paymentsOf = async (db, invoiceId) => {
  const { rows } = await db.query(
    `SELECT e.id, e.amount, to_char(e.paid_on, 'YYYY-MM-DD') AS paid_on, e.reference, m.label AS method, a.label AS account
       FROM treasury_entries e
       LEFT JOIN payment_methods m ON m.id = e.payment_method_id
       LEFT JOIN treasury_accounts a ON a.id = e.account_id
      WHERE e.invoice_id = $1 AND e.status = 'reglee'
      ORDER BY e.paid_on, e.id`,
    [invoiceId],
  );
  return rows.map((r) => ({
    id: r.id,
    amount: round(r.amount),
    paidOn: r.paid_on,
    fiscalYear: fiscalYearOf(r.paid_on),
    method: r.method,
    account: r.account,
    reference: r.reference,
  }));
};

// Facture verrouillée, avec son total et ce qui est déjà payé
const lockInvoice = async (db, id) => {
  const { rows } = await db.query(
    `SELECT i.*, (SELECT coalesce(sum(quantity * unit_price), 0) FROM invoice_lines WHERE invoice_id = i.id) AS total,
            (SELECT coalesce(sum(amount), 0) FROM treasury_entries WHERE invoice_id = i.id AND status = 'reglee') AS paid
       FROM invoices i WHERE i.id = $1 FOR UPDATE`,
    [id],
  );
  if (!rows.length) throw new HttpError(404, "Facture introuvable");
  return rows[0];
};

const recordPayment = (invoiceId, { amount, paidOn, paymentMethodId, accountId, reference }, actor) =>
  withTransaction(async (db) => {
    const invoice = await lockInvoice(db, invoiceId);
    if (invoice.status !== "emise") throw new HttpError(409, "Cette facture est annulée");
    const remaining = round(invoice.total - invoice.paid);
    if (amount > remaining) throw new HttpError(400, `Le paiement dépasse le reste dû (${remaining.toFixed(2)} €)`);
    const { rows: method } = await db.query("SELECT archived FROM payment_methods WHERE id = $1", [paymentMethodId]);
    if (!method.length || method[0].archived) throw new HttpError(400, "Mode de paiement inconnu ou archivé");
    const { rows: category } = await db.query("SELECT id, commission_id FROM treasury_categories WHERE system_key = 'cachets'");
    const { rows } = await db.query(
      `INSERT INTO treasury_entries (kind, label, amount, commission_id, category_id, due_on, status, paid_on, payment_method_id,
                                     account_id, reference, event_id, invoice_id, created_by)
       VALUES ('recette', $1, $2, $3, $4, $5, 'reglee', $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [
        `Facture ${invoice.number} : ${invoice.title}`,
        amount,
        category[0]?.commission_id ?? null,
        category[0]?.id ?? null,
        paidOn,
        paymentMethodId,
        await accountForPayment(db, accountId),
        reference || null,
        invoice.event_id,
        invoiceId,
        actor.id,
      ],
    );
    await audit(db, {
      actorId: actor.id,
      action: "invoice.payment.add",
      targetType: "invoice",
      targetId: invoiceId,
      details: { entryId: rows[0].id, amount, paidOn },
    });
  });

const removePayment = (invoiceId, entryId, actor) =>
  withTransaction(async (db) => {
    await lockInvoice(db, invoiceId);
    const { rows } = await db.query("DELETE FROM treasury_entries WHERE id = $1 AND invoice_id = $2 RETURNING amount", [
      entryId,
      invoiceId,
    ]);
    if (!rows.length) throw new HttpError(404, "Paiement introuvable");
    await audit(db, {
      actorId: actor.id,
      action: "invoice.payment.remove",
      targetType: "invoice",
      targetId: invoiceId,
      details: { entryId, amount: Number(rows[0].amount) },
    });
  });

module.exports = { paymentsOf, recordPayment, removePayment };
