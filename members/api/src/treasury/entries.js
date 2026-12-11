/**
 * Écritures de la trésorerie : recettes et dépenses d'un exercice, « prévues » puis « réglées ».
 * La catégorie doit convenir au type d'écriture ; sa commission est reprise si aucune n'est indiquée.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");
const { boundsOf } = require("./fiscalYear");
const { attachmentsOf } = require("./attachments");
const { config } = require("../config");
const { accountForPayment } = require("./accounts");

const COLUMNS = {
  kind: "kind",
  label: "label",
  amount: "amount",
  commissionId: "commission_id",
  categoryId: "category_id",
  dueOn: "due_on",
  eventId: "event_id",
  notes: "notes",
};

const SELECT = `
  SELECT e.*, to_char(e.due_on, 'YYYY-MM-DD') AS due_day, to_char(e.paid_on, 'YYYY-MM-DD') AS paid_day,
         c.label AS commission, k.label AS category, m.label AS payment_method, a.label AS account,
         ev.title AS event_title, to_char(ev.starts_at AT TIME ZONE '${config.timeZone}', 'YYYY-MM-DD') AS event_day,
         ec.id AS claim_id, inv.number AS invoice_number
    FROM treasury_entries e
    LEFT JOIN invoices inv ON inv.id = e.invoice_id
    LEFT JOIN events ev ON ev.id = e.event_id
    LEFT JOIN expense_claims ec ON ec.entry_id = e.id
    LEFT JOIN treasury_accounts a ON a.id = e.account_id
    LEFT JOIN commissions c ON c.id = e.commission_id
    LEFT JOIN treasury_categories k ON k.id = e.category_id
    LEFT JOIN payment_methods m ON m.id = e.payment_method_id`;

const toEntry = (r, attachments = []) => ({
  id: r.id,
  kind: r.kind,
  label: r.label,
  amount: Number(r.amount),
  commission: r.commission_id ? { id: r.commission_id, label: r.commission } : null,
  category: r.category_id ? { id: r.category_id, label: r.category } : null,
  dueOn: r.due_day,
  status: r.status,
  paidOn: r.paid_day,
  paymentMethod: r.payment_method_id ? { id: r.payment_method_id, label: r.payment_method } : null,
  account: r.account_id ? { id: r.account_id, label: r.account } : null,
  reference: r.reference,
  notes: r.notes,
  // Recette tenue par l'application : elle suit la cotisation de ce membre
  membership: r.membership_user_id ? { userId: r.membership_user_id, seasonId: r.membership_season_id } : null,
  // Prestation concernée, et demande de défraiement dont la dépense est issue
  event: r.event_id ? { id: r.event_id, title: r.event_title, day: r.event_day } : null,
  claimId: r.claim_id,
  // Paiement d'une facture du Tour
  invoice: r.invoice_id ? { id: r.invoice_id, number: r.invoice_number } : null,
  attachments,
});

// Lignes -> écritures, avec les métadonnées de leurs justificatifs
const withAttachments = async (rows, db = pool) => {
  const map = await attachmentsOf(
    rows.map((r) => r.id),
    db,
  );
  return rows.map((r) => toEntry(r, map.get(r.id)));
};

const round = (n) => Math.round(n * 100) / 100;

// Totaux : réglé et prévu, par type, et solde de ce qui est réglé
const totalsOf = (entries) => {
  const sum = (kind, status) =>
    round(entries.filter((e) => e.kind === kind && e.status === status).reduce((total, e) => total + e.amount, 0));
  const totals = {
    recettes: { reglee: sum("recette", "reglee"), prevue: sum("recette", "prevue") },
    depenses: { reglee: sum("depense", "reglee"), prevue: sum("depense", "prevue") },
  };
  totals.solde = round(totals.recettes.reglee - totals.depenses.reglee);
  totals.soldePrevu = round(totals.solde + totals.recettes.prevue - totals.depenses.prevue);
  return totals;
};

/**
 * Écritures d'un exercice (les plus récentes d'abord), avec filtres facultatifs : type, commission, catégorie, statut, compte,
 * prestation.
 * Les totaux portent sur les écritures filtrées.
 */
const listEntries = async (fiscalYear, filters = {}) => {
  const { start, end } = boundsOf(fiscalYear);
  const { rows } = await pool.query(
    `${SELECT}
      WHERE coalesce(e.paid_on, e.due_on) BETWEEN $1 AND $2
        AND ($3::text IS NULL OR e.kind = $3) AND ($4::int IS NULL OR e.commission_id = $4)
        AND ($5::int IS NULL OR e.category_id = $5) AND ($6::text IS NULL OR e.status = $6)
        AND ($7::int IS NULL OR e.account_id = $7) AND ($8::int IS NULL OR e.event_id = $8)
      ORDER BY coalesce(e.paid_on, e.due_on) DESC, e.id DESC`,
    [
      start,
      end,
      filters.kind || null,
      filters.commissionId || null,
      filters.categoryId || null,
      filters.status || null,
      filters.accountId || null,
      filters.eventId || null,
    ],
  );
  const entries = await withAttachments(rows);
  return { fiscalYear, start, end, entries, totals: totalsOf(entries) };
};

const getEntry = async (id, db = pool) => {
  const { rows } = await db.query(`${SELECT} WHERE e.id = $1`, [id]);
  if (!rows.length) throw new HttpError(404, "Écriture introuvable");
  return (await withAttachments(rows, db))[0];
};

// Vérifie la catégorie (existante, active, du bon type) et en reprend la commission au besoin
const withCategory = async (db, data, kind) => {
  if (!data.categoryId) return data;
  const { rows } = await db.query("SELECT kind, commission_id, archived FROM treasury_categories WHERE id = $1", [
    data.categoryId,
  ]);
  const category = rows[0];
  if (!category || category.archived) throw new HttpError(400, "Catégorie inconnue ou archivée");
  if (category.kind !== "les_deux" && category.kind !== kind) {
    throw new HttpError(400, `Cette catégorie est réservée aux ${category.kind === "recette" ? "recettes" : "dépenses"}`);
  }
  return "commissionId" in data ? data : { ...data, commissionId: category.commission_id };
};

// Une recette de cotisation se modifie depuis l'adhésion du membre, une dépense de défraiement depuis sa demande,
// le paiement d'une facture depuis la facture
const assertManual = (entry) => {
  if (entry.membership)
    throw new HttpError(409, "Cette recette suit la cotisation du membre : modifiez la cotisation sur sa fiche");
  if (entry.claimId)
    throw new HttpError(409, "Cette dépense suit une demande de défraiement : rouvrez la demande pour la changer");
  if (entry.invoice) throw new HttpError(409, `Ce paiement suit la facture ${entry.invoice.number} : gérez-le depuis la facture`);
};

// Seule une prestation se rattache à une écriture
const assertPrestation = async (db, eventId) => {
  if (!eventId) return;
  const { rows } = await db.query("SELECT kind FROM events WHERE id = $1", [eventId]);
  if (rows[0]?.kind !== "prestation") throw new HttpError(400, "Prestation introuvable");
};

const createEntry = (input, actor) =>
  withTransaction(async (db) => {
    await assertPrestation(db, input.eventId);
    const data = await withCategory(db, input, input.kind);
    const keys = Object.keys(COLUMNS).filter((k) => k in data);
    const { rows } = await db.query(
      `INSERT INTO treasury_entries (${keys.map((k) => COLUMNS[k]).join(", ")}, created_by)
       VALUES (${keys.map((_, i) => `$${i + 1}`).join(", ")}, $${keys.length + 1}) RETURNING id`,
      [...keys.map((k) => data[k]), actor.id],
    );
    await audit(db, {
      actorId: actor.id,
      action: "treasury.entry.create",
      targetType: "treasury_entry",
      targetId: rows[0].id,
      details: data,
    });
    return getEntry(rows[0].id, db);
  });

const updateEntry = (id, input, actor) =>
  withTransaction(async (db) => {
    const current = await getEntry(id, db);
    assertManual(current);
    await assertPrestation(db, input.eventId);
    const changes = await withCategory(db, input, input.kind || current.kind);
    const keys = Object.keys(COLUMNS).filter((k) => k in changes);
    await db.query(
      `UPDATE treasury_entries SET ${keys.map((k, i) => `${COLUMNS[k]} = $${i + 1}`).join(", ")}, updated_at = now()
        WHERE id = $${keys.length + 1}`,
      [...keys.map((k) => changes[k]), id],
    );
    await audit(db, {
      actorId: actor.id,
      action: "treasury.entry.update",
      targetType: "treasury_entry",
      targetId: id,
      details: changes,
    });
    return getEntry(id, db);
  });

const deleteEntry = (id, actor) =>
  withTransaction(async (db) => {
    const entry = await getEntry(id, db);
    assertManual(entry);
    await db.query("DELETE FROM treasury_entries WHERE id = $1", [id]);
    await audit(db, {
      actorId: actor.id,
      action: "treasury.entry.delete",
      targetType: "treasury_entry",
      targetId: id,
      details: { label: entry.label, amount: entry.amount, kind: entry.kind, status: entry.status },
    });
  });

// Enregistre le règlement (date, compte, mode, référence) : l'écriture passe à « réglée » ; sans règlement, elle redevient « prévue »
const settleEntry = (id, payment, actor) =>
  withTransaction(async (db) => {
    const entry = await getEntry(id, db);
    // Le règlement d'une cotisation ne s'annule pas ici ; celui d'un défraiement, si (pour rouvrir la demande)
    if (entry.invoice || (!payment && entry.membership)) assertManual(entry);
    const accountId = payment ? await accountForPayment(db, payment.accountId) : null;
    if (payment) {
      const { rows } = await db.query("SELECT archived FROM payment_methods WHERE id = $1", [payment.paymentMethodId]);
      if (!rows.length || rows[0].archived) throw new HttpError(400, "Mode de paiement inconnu ou archivé");
    }
    await db.query(
      `UPDATE treasury_entries SET status = $1, paid_on = $2, payment_method_id = $3, reference = $4, account_id = $5,
              updated_at = now()
        WHERE id = $6`,
      payment
        ? ["reglee", payment.paidOn, payment.paymentMethodId, payment.reference || null, accountId, id]
        : ["prevue", null, null, null, null, id],
    );
    await audit(db, {
      actorId: actor.id,
      action: payment ? "treasury.entry.settle" : "treasury.entry.unsettle",
      targetType: "treasury_entry",
      targetId: id,
      details: payment || {},
    });
    return getEntry(id, db);
  });

module.exports = { listEntries, getEntry, createEntry, updateEntry, deleteEntry, settleEntry };
