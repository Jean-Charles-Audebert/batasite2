/**
 * Factures du Tour, établies à partir d'un devis accepté : client, contact, prestation, objet et lignes sont copiés,
 * l'échéance suit le délai de paiement de l'association. Une facture émise ne se modifie ni ne se supprime ;
 * en cas d'erreur, on l'annule avec un motif : elle garde son numéro, un avoir numéroté la reprend pour son
 * montant total, et l'on en émet une nouvelle.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");
const { paymentsOf } = require("./invoicePayments");

const STATUSES = Object.freeze([
  { key: "emise", label: "Émise" },
  { key: "annulee", label: "Annulée" },
]);
const STATUS_KEYS = STATUSES.map((s) => s.key);

const round = (n) => Math.round(Number(n) * 100) / 100;
const day = (column) => `to_char(${column}, 'YYYY-MM-DD')`;

const SELECT = `
  SELECT i.*, ${day("i.issued_on")} AS issued_date, ${day("i.due_on")} AS due_date, ${day("i.event_day")} AS event_date,
         t.total, t.paid, i.status = 'emise' AND i.due_on < CURRENT_DATE AND t.paid < t.total AS overdue,
         c.name AS client_name, ct.name AS contact_name, ct.role AS contact_role, q.number AS quote_number,
         e.title AS event_title, cn.number AS credit_number, ${day("cn.issued_on")} AS credit_date
    FROM invoices i
    CROSS JOIN LATERAL (
      SELECT (SELECT coalesce(sum(l.quantity * l.unit_price), 0) FROM invoice_lines l WHERE l.invoice_id = i.id) AS total,
             (SELECT coalesce(sum(p.amount), 0) FROM treasury_entries p WHERE p.invoice_id = i.id AND p.status = 'reglee') AS paid
    ) t
    JOIN clients c ON c.id = i.client_id
    LEFT JOIN client_contacts ct ON ct.id = i.contact_id
    LEFT JOIN quotes q ON q.id = i.quote_id
    LEFT JOIN events e ON e.id = i.event_id
    LEFT JOIN credit_notes cn ON cn.invoice_id = i.id`;

const toInvoice = (r) => ({
  id: r.id,
  number: r.number,
  client: { id: r.client_id, name: r.client_name },
  contact: r.contact_id ? { id: r.contact_id, name: r.contact_name, role: r.contact_role } : null,
  quote: r.quote_id ? { id: r.quote_id, number: r.quote_number } : null,
  event: r.event_id ? { id: r.event_id, title: r.event_title } : null,
  title: r.title,
  eventDay: r.event_date,
  place: r.place,
  notes: r.notes,
  issuedOn: r.issued_date,
  dueOn: r.due_date,
  status: r.status,
  overdue: r.overdue,
  cancelReason: r.cancel_reason,
  creditNote: r.credit_number ? { number: r.credit_number, issuedOn: r.credit_date } : null,
  total: round(r.total),
  paid: round(r.paid),
  remaining: round(r.total - r.paid),
});

/** Factures (les plus récentes d'abord), filtrées au besoin par statut ou par client. */
const listInvoices = async ({ status, clientId } = {}) => {
  const { rows } = await pool.query(
    `${SELECT} WHERE ($1::text IS NULL OR i.status = $1) AND ($2::int IS NULL OR i.client_id = $2)
     ORDER BY i.issued_on DESC, i.id DESC`,
    [status || null, clientId || null],
  );
  return rows.map(toInvoice);
};

const getInvoice = async (id, db = pool) => {
  const { rows } = await db.query(`${SELECT} WHERE i.id = $1`, [id]);
  if (!rows.length) throw new HttpError(404, "Facture introuvable");
  const [{ rows: lines }, payments] = await Promise.all([
    db.query("SELECT * FROM invoice_lines WHERE invoice_id = $1 ORDER BY position, id", [id]),
    paymentsOf(db, id),
  ]);
  return {
    ...toInvoice(rows[0]),
    lines: lines.map((l) => ({
      id: l.id,
      label: l.label,
      quantity: Number(l.quantity),
      unitPrice: round(l.unit_price),
      amount: round(l.quantity * l.unit_price),
    })),
    payments,
  };
};

/** Facture en cours d'un devis, s'il y en a une. */
const invoiceOfQuote = async (db, quoteId) => {
  const { rows } = await db.query("SELECT id, number FROM invoices WHERE quote_id = $1 AND status = 'emise'", [quoteId]);
  return rows[0] || null;
};

// Numéro suivant de l'année, sans trou : F-2027-0001… pour les factures, A-2027-0001… pour les avoirs
const nextNumber = async (db, table = "invoices", prefix = "F") => {
  const year = new Date().getFullYear();
  await db.query(`LOCK TABLE ${table} IN SHARE ROW EXCLUSIVE MODE`);
  const { rows } = await db.query(
    `SELECT coalesce(max(split_part(number, '-', 3)::int), 0) AS n FROM ${table} WHERE number LIKE $1`,
    [`${prefix}-${year}-%`],
  );
  return `${prefix}-${year}-${String(rows[0].n + 1).padStart(4, "0")}`;
};

/** Émet la facture d'un devis accepté (une seule en cours par devis). */
const createFromQuote = (quoteId, { dueOn, notes }, actor) =>
  withTransaction(async (db) => {
    const { rows } = await db.query("SELECT * FROM quotes WHERE id = $1 FOR UPDATE", [quoteId]);
    const quote = rows[0];
    if (!quote) throw new HttpError(404, "Devis introuvable");
    if (quote.status !== "accepte") throw new HttpError(409, "Seul un devis accepté se facture");
    const existing = await invoiceOfQuote(db, quoteId);
    if (existing) throw new HttpError(409, `Ce devis est déjà facturé (${existing.number})`);
    const { rows: org } = await db.query("SELECT payment_days FROM organization");
    const number = await nextNumber(db);
    const { rows: created } = await db.query(
      `INSERT INTO invoices (number, quote_id, client_id, contact_id, event_id, title, event_day, place, notes, due_on, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, coalesce($10::date, CURRENT_DATE + $11::int), $12) RETURNING id`,
      [
        number,
        quoteId,
        quote.client_id,
        quote.contact_id,
        quote.event_id,
        quote.title,
        quote.event_day,
        quote.place,
        notes ?? quote.notes,
        dueOn || null,
        org[0].payment_days,
        actor.id,
      ],
    );
    const id = created[0].id;
    await db.query(
      `INSERT INTO invoice_lines (invoice_id, position, label, quantity, unit_price)
       SELECT $1, position, label, quantity, unit_price FROM quote_lines WHERE quote_id = $2`,
      [id, quoteId],
    );
    await audit(db, { actorId: actor.id, action: "invoice.create", targetType: "invoice", targetId: id, details: { number } });
    return getInvoice(id, db);
  });

/** Annule une facture émise par un avoir : elle garde son numéro, le devis peut être facturé de nouveau. */
const cancelInvoice = (id, reason, actor) =>
  withTransaction(async (db) => {
    const { rows } = await db.query("SELECT number, status FROM invoices WHERE id = $1 FOR UPDATE", [id]);
    if (!rows.length) throw new HttpError(404, "Facture introuvable");
    if (rows[0].status !== "emise") throw new HttpError(409, "Cette facture est déjà annulée");
    const { rows: paid } = await db.query("SELECT 1 FROM treasury_entries WHERE invoice_id = $1 LIMIT 1", [id]);
    if (paid.length) throw new HttpError(409, "Cette facture a reçu des paiements : supprimez-les avant de l'annuler");
    await db.query("UPDATE invoices SET status = 'annulee', cancel_reason = $1, cancelled_at = now() WHERE id = $2", [
      reason,
      id,
    ]);
    const creditNumber = await nextNumber(db, "credit_notes", "A");
    await db.query("INSERT INTO credit_notes (number, invoice_id, reason, created_by) VALUES ($1, $2, $3, $4)", [
      creditNumber,
      id,
      reason,
      actor.id,
    ]);
    await audit(db, {
      actorId: actor.id,
      action: "invoice.cancel",
      targetType: "invoice",
      targetId: id,
      details: { number: rows[0].number, creditNote: creditNumber, reason },
    });
    return getInvoice(id, db);
  });

module.exports = { STATUSES, STATUS_KEYS, listInvoices, getInvoice, invoiceOfQuote, createFromQuote, cancelInvoice };
