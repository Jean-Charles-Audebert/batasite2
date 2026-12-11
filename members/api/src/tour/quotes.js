/**
 * Devis du Tour. Un brouillon se modifie librement (lignes comprises) ; l'envoi fige le devis, fixe sa date et
 * sa validité et prévoit une relance ; le client l'accepte ou le refuse. Un devis envoyé dont la validité est
 * passée est signalé « expiré » sans changer de statut : on peut encore l'accepter s'il revient signé.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");
const { config } = require("../config");
const { remindersOf, planReminder } = require("./quoteReminders");
const { applyDecision, undoDecision } = require("./quoteAgenda");
const { invoiceOfQuote } = require("./invoices");
const { flushOutboxLater } = require("../notifications/service");

const STATUSES = Object.freeze([
  { key: "brouillon", label: "Brouillon" },
  { key: "envoye", label: "Envoyé" },
  { key: "accepte", label: "Accepté" },
  { key: "refuse", label: "Refusé" },
]);
const STATUS_KEYS = STATUSES.map((s) => s.key);

// Passages d'un statut à l'autre ; revenir au brouillon permet de corriger un devis envoyé par erreur
const TRANSITIONS = {
  brouillon: ["envoye"],
  envoye: ["accepte", "refuse", "brouillon"],
  accepte: ["envoye"],
  refuse: ["envoye"],
};

const VALIDITY_DAYS = 30; // validité proposée à l'envoi
const REMINDER_DAYS = 15; // relance prévue après l'envoi

const round = (n) => Math.round(Number(n) * 100) / 100;
const day = (column) => `to_char(${column}, 'YYYY-MM-DD')`;

const SELECT = `
  SELECT q.*, ${day("q.event_day")} AS event_date, ${day("q.issued_on")} AS issued_date, ${day("q.valid_until")} AS valid_date,
         ${day("q.decided_on")} AS decided_date, q.status = 'envoye' AND q.valid_until < CURRENT_DATE AS expired,
         c.name AS client_name, ct.name AS contact_name, ct.role AS contact_role, ct.email AS contact_email,
         e.title AS event_title, e.status AS event_status, to_char(e.starts_at AT TIME ZONE '${config.timeZone}', 'YYYY-MM-DD') AS event_starts,
         (SELECT coalesce(sum(l.quantity * l.unit_price), 0) FROM quote_lines l WHERE l.quote_id = q.id) AS total
    FROM quotes q
    JOIN clients c ON c.id = q.client_id
    LEFT JOIN client_contacts ct ON ct.id = q.contact_id
    LEFT JOIN events e ON e.id = q.event_id`;

const toQuote = (r) => ({
  id: r.id,
  number: r.number,
  client: { id: r.client_id, name: r.client_name },
  contact: r.contact_id ? { id: r.contact_id, name: r.contact_name, role: r.contact_role, email: r.contact_email } : null,
  event: r.event_id ? { id: r.event_id, title: r.event_title, day: r.event_starts, status: r.event_status } : null,
  title: r.title,
  eventDay: r.event_date,
  place: r.place,
  status: r.status,
  expired: r.expired,
  issuedOn: r.issued_date,
  validUntil: r.valid_date,
  decidedOn: r.decided_date,
  notes: r.notes,
  total: round(r.total),
});

/** Devis (les plus récents d'abord), filtrés au besoin par statut ou par client. */
const listQuotes = async ({ status, clientId } = {}) => {
  const { rows } = await pool.query(
    `${SELECT} WHERE ($1::text IS NULL OR q.status = $1) AND ($2::int IS NULL OR q.client_id = $2) ORDER BY q.created_at DESC, q.id DESC`,
    [status || null, clientId || null],
  );
  return rows.map(toQuote);
};

/** Devis complet : lignes (avec leur montant) et relances. */
const getQuote = async (id, db = pool) => {
  const { rows } = await db.query(`${SELECT} WHERE q.id = $1`, [id]);
  if (!rows.length) throw new HttpError(404, "Devis introuvable");
  const [{ rows: lines }, reminders, invoice] = await Promise.all([
    db.query("SELECT * FROM quote_lines WHERE quote_id = $1 ORDER BY position, id", [id]),
    remindersOf(db, id),
    invoiceOfQuote(db, id),
  ]);
  return {
    ...toQuote(rows[0]),
    lines: lines.map((l) => ({
      id: l.id,
      label: l.label,
      quantity: Number(l.quantity),
      unitPrice: round(l.unit_price),
      amount: round(l.quantity * l.unit_price),
    })),
    reminders,
    invoice,
  };
};

// Numéro suivant de l'année : D-2027-0001, D-2027-0002… (un brouillon supprimé ne libère pas son numéro)
const nextNumber = async (db) => {
  const year = new Date().getFullYear();
  await db.query("LOCK TABLE quotes IN SHARE ROW EXCLUSIVE MODE");
  const { rows } = await db.query(
    "SELECT coalesce(max(split_part(number, '-', 3)::int), 0) AS n FROM quotes WHERE number LIKE $1",
    [`D-${year}-%`],
  );
  return `D-${year}-${String(rows[0].n + 1).padStart(4, "0")}`;
};

// Le contact et la prestation choisis doivent être ceux du client
const checkLinks = async (db, clientId, { contactId, eventId }) => {
  const { rows } = await db.query("SELECT archived FROM clients WHERE id = $1", [clientId]);
  if (!rows.length) throw new HttpError(400, "Client inconnu");
  if (contactId) {
    const { rows: c } = await db.query("SELECT client_id FROM client_contacts WHERE id = $1", [contactId]);
    if (c[0]?.client_id !== clientId) throw new HttpError(400, "Ce contact n'est pas celui du client choisi");
  }
  if (eventId) {
    const { rows: e } = await db.query("SELECT kind FROM events WHERE id = $1", [eventId]);
    if (e[0]?.kind !== "prestation") throw new HttpError(400, "Prestation introuvable");
  }
};

const replaceLines = async (db, quoteId, lines) => {
  await db.query("DELETE FROM quote_lines WHERE quote_id = $1", [quoteId]);
  for (const [position, l] of lines.entries()) {
    await db.query("INSERT INTO quote_lines (quote_id, position, label, quantity, unit_price) VALUES ($1, $2, $3, $4, $5)", [
      quoteId,
      position,
      l.label,
      l.quantity,
      l.unitPrice,
    ]);
  }
};

const COLUMNS = {
  clientId: "client_id",
  contactId: "contact_id",
  eventId: "event_id",
  title: "title",
  eventDay: "event_day",
  place: "place",
  notes: "notes",
};

const createQuote = ({ lines = [], ...data }, actor) =>
  withTransaction(async (db) => {
    await checkLinks(db, data.clientId, data);
    const keys = Object.keys(COLUMNS).filter((k) => k in data);
    const { rows } = await db.query(
      `INSERT INTO quotes (number, created_by, ${keys.map((k) => COLUMNS[k]).join(", ")})
       VALUES ($1, $2, ${keys.map((_, i) => `$${i + 3}`).join(", ")}) RETURNING id, number`,
      [await nextNumber(db), actor.id, ...keys.map((k) => data[k])],
    );
    await replaceLines(db, rows[0].id, lines);
    await audit(db, {
      actorId: actor.id,
      action: "quote.create",
      targetType: "quote",
      targetId: rows[0].id,
      details: { number: rows[0].number },
    });
    return getQuote(rows[0].id, db);
  });

const lockQuote = async (db, id) => {
  const { rows } = await db.query("SELECT * FROM quotes WHERE id = $1 FOR UPDATE", [id]);
  if (!rows.length) throw new HttpError(404, "Devis introuvable");
  return rows[0];
};

// Seul un brouillon se modifie ; ses lignes sont remplacées si elles sont fournies
const updateQuote = (id, { lines, ...data }, actor) =>
  withTransaction(async (db) => {
    const current = await lockQuote(db, id);
    if (current.status !== "brouillon") throw new HttpError(409, "Seul un brouillon se modifie : repassez le devis en brouillon");
    const clientId = data.clientId ?? current.client_id;
    // Changer de client retire le contact de l'ancien
    if (data.clientId && data.clientId !== current.client_id && !("contactId" in data)) data.contactId = null;
    await checkLinks(db, clientId, {
      contactId: "contactId" in data ? data.contactId : current.contact_id,
      eventId: "eventId" in data ? data.eventId : current.event_id,
    });
    const keys = Object.keys(COLUMNS).filter((k) => k in data);
    if (keys.length) {
      await db.query(
        `UPDATE quotes SET ${keys.map((k, i) => `${COLUMNS[k]} = $${i + 1}`).join(", ")}, updated_at = now() WHERE id = $${keys.length + 1}`,
        [...keys.map((k) => data[k]), id],
      );
    }
    if (lines) await replaceLines(db, id, lines);
    await audit(db, {
      actorId: actor.id,
      action: "quote.update",
      targetType: "quote",
      targetId: id,
      details: { number: current.number },
    });
    return getQuote(id, db);
  });

const deleteQuote = (id, actor) =>
  withTransaction(async (db) => {
    const current = await lockQuote(db, id);
    if (current.status !== "brouillon") throw new HttpError(409, "Seul un brouillon se supprime");
    await db.query("DELETE FROM quotes WHERE id = $1", [id]);
    await audit(db, {
      actorId: actor.id,
      action: "quote.delete",
      targetType: "quote",
      targetId: id,
      details: { number: current.number },
    });
  });

/**
 * Change le statut. L'envoi exige au moins une ligne, date le devis (validUntil : 30 jours par défaut) et prévoit
 * une relance 15 jours plus tard ; accepter ou refuser date la décision et la reporte dans l'agenda (quoteAgenda).
 */
const setStatus = async (id, { status, validUntil }, actor) => {
  let notified = false;
  const quote = await withTransaction(async (db) => {
    const current = await lockQuote(db, id);
    if (!TRANSITIONS[current.status].includes(status)) {
      throw new HttpError(
        409,
        `Un devis ${STATUSES.find((s) => s.key === current.status).label.toLowerCase()} ne peut pas passer à ce statut`,
      );
    }
    if (current.status === "accepte" && (await invoiceOfQuote(db, id))) {
      throw new HttpError(409, "Ce devis est facturé : annulez d'abord la facture");
    }
    if (status === "envoye" && current.status === "brouillon") {
      const { rows } = await db.query("SELECT count(*)::int AS n FROM quote_lines WHERE quote_id = $1", [id]);
      if (!rows[0].n) throw new HttpError(400, "Ajoutez au moins une ligne avant d'envoyer le devis");
      await db.query(
        `UPDATE quotes SET status = 'envoye', issued_on = CURRENT_DATE, decided_on = NULL,
                valid_until = coalesce($1::date, CURRENT_DATE + $2::int), updated_at = now() WHERE id = $3`,
        [validUntil || null, VALIDITY_DAYS, id],
      );
      await planReminder(db, id, REMINDER_DAYS, "Relancer le client si le devis n'est pas revenu");
    } else if (status === "envoye") {
      await db.query("UPDATE quotes SET status = 'envoye', decided_on = NULL, updated_at = now() WHERE id = $1", [id]);
      await undoDecision(db, current, actor);
    } else if (status === "brouillon") {
      await db.query(
        "UPDATE quotes SET status = 'brouillon', issued_on = NULL, valid_until = NULL, updated_at = now() WHERE id = $1",
        [id],
      );
      // Un brouillon n'attend pas de réponse : ses relances en attente seront reprévues au prochain envoi
      await db.query("DELETE FROM quote_reminders WHERE quote_id = $1 AND done_at IS NULL", [id]);
    } else {
      await db.query("UPDATE quotes SET status = $1, decided_on = CURRENT_DATE, updated_at = now() WHERE id = $2", [status, id]);
      // Plus besoin de relancer un devis tranché
      await db.query("UPDATE quote_reminders SET done_at = now(), done_by = $1 WHERE quote_id = $2 AND done_at IS NULL", [
        actor.id,
        id,
      ]);
      const { rows } = await db.query(
        "SELECT coalesce(sum(quantity * unit_price), 0) AS total FROM quote_lines WHERE quote_id = $1",
        [id],
      );
      notified = await applyDecision(db, current, status, round(rows[0].total), actor);
    }
    await audit(db, {
      actorId: actor.id,
      action: "quote.status",
      targetType: "quote",
      targetId: id,
      details: { from: current.status, to: status },
    });
    return getQuote(id, db);
  });
  if (notified) flushOutboxLater();
  return quote;
};

module.exports = { STATUSES, STATUS_KEYS, listQuotes, getQuote, createQuote, updateQuote, deleteQuote, setStatus };
