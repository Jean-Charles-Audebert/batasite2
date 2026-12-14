/**
 * Report de la décision d'un devis dans l'agenda :
 *  - accepté : la prestation rattachée est confirmée (client, organisateur et cachet complétés s'ils manquent) ;
 *    sans prestation, elle est créée, confirmée, à la date prévue du devis (14 h, à ajuster) et les membres sont prévenus ;
 *    elle reste « à compléter » pour le bureau jusqu'à sa première modification dans l'agenda ;
 *  - refusé : une prestation encore « à confirmer » passe « sans suite » ;
 *  - décision annulée : la prestation retrouve son statut d'avant, sauf si quelqu'un l'a changé entre-temps
 *    (une prestation créée par l'acceptation est gardée, « à confirmer » : des membres ont pu y répondre).
 */
const { HttpError } = require("../../../../shared/http");
const { config } = require("../config");
const { audit } = require("../lib/audit");
const { getEvent } = require("../events/service");
const { notifyCreated } = require("../events/notifications");

const DEFAULT_START = "14:00";

const remember = (db, quoteId, before, set) =>
  db.query("UPDATE quotes SET event_status_before = $1, event_status_set = $2 WHERE id = $3", [before, set, quoteId]);

const setEventStatus = async (db, eventId, status, actor) => {
  await db.query("UPDATE events SET status = $1, updated_at = now() WHERE id = $2", [status, eventId]);
  await audit(db, { actorId: actor.id, action: "event.update", targetType: "event", targetId: eventId, details: { status } });
};

// Nouvelle prestation confirmée tirée du devis ; retourne son id
const createPrestation = async (db, quote, total, actor) => {
  if (!quote.event_day) throw new HttpError(400, "Indiquez la date prévue de la prestation : elle sera ajoutée à l'agenda");
  const { rows } = await db.query(
    `INSERT INTO events (kind, title, starts_at, place, status, client_id, client_contact_id, fee_amount, created_by,
                         details_pending)
     VALUES ('prestation', $1, ($2::date + $3::time) AT TIME ZONE $4, $5, 'confirme', $6, $7, $8, $9, true) RETURNING id`,
    [
      quote.title,
      quote.event_day,
      DEFAULT_START,
      config.timeZone,
      quote.place,
      quote.client_id,
      quote.contact_id,
      total,
      actor.id,
    ],
  );
  const eventId = rows[0].id;
  await db.query("UPDATE quotes SET event_id = $1 WHERE id = $2", [eventId, quote.id]);
  await audit(db, {
    actorId: actor.id,
    action: "event.create",
    targetType: "event",
    targetId: eventId,
    details: { quote: quote.number },
  });
  await notifyCreated(db, await getEvent(eventId, db), actor);
  return eventId;
};

/** Accepté ou refusé : reporte la décision sur la prestation. Retourne true si des notifications sont à envoyer. */
const applyDecision = async (db, quote, status, total, actor) => {
  if (status === "accepte" && !quote.event_id) {
    await createPrestation(db, quote, total, actor);
    await remember(db, quote.id, null, "confirme");
    return true;
  }
  if (!quote.event_id) return false;
  const { rows } = await db.query("SELECT status FROM events WHERE id = $1 FOR UPDATE", [quote.event_id]);
  const before = rows[0].status;
  const target =
    status === "accepte" ? (before === "annule" ? null : "confirme") : before === "a_confirmer" ? "sans_suite" : null;
  if (status === "accepte") {
    await db.query(
      `UPDATE events SET client_id = coalesce(client_id, $1), client_contact_id = coalesce(client_contact_id, $2),
              fee_amount = coalesce(fee_amount, $3) WHERE id = $4`,
      [quote.client_id, quote.contact_id, total, quote.event_id],
    );
  }
  if (target && target !== before) await setEventStatus(db, quote.event_id, target, actor);
  await remember(db, quote.id, before, target && target !== before ? target : null);
  return false;
};

/** Décision annulée : la prestation retrouve son statut d'avant si personne n'y a touché depuis. */
const undoDecision = async (db, quote, actor) => {
  if (quote.event_id && quote.event_status_set) {
    const { rows } = await db.query("SELECT status FROM events WHERE id = $1 FOR UPDATE", [quote.event_id]);
    if (rows[0].status === quote.event_status_set) {
      await setEventStatus(db, quote.event_id, quote.event_status_before || "a_confirmer", actor);
    }
  }
  await remember(db, quote.id, null, null);
};

module.exports = { applyDecision, undoDecision };
