/**
 * Demandes de défraiement : un membre qui a joué une prestation (présent, ou chauffeur du camion) demande, à partir
 * du jour de la prestation, le remboursement d'un trajet ou d'un frais. Le trajet est chiffré par le barème
 * kilométrique de son véhicule, figé au jour de la demande. Tant qu'elle n'est pas traitée, le membre la modifie,
 * la retire et y joint ses justificatifs ; la trésorerie voit toutes les demandes.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");
const { displayName } = require("../auth/permissions");
const { attachmentsOf } = require("./attachments");
const { config } = require("../config");

const STATUSES = Object.freeze([
  { key: "demandee", label: "Demandée" },
  { key: "validee", label: "Validée" },
  { key: "refusee", label: "Refusée" },
]);

const round = (n) => Math.round(Number(n) * 100) / 100;

const SELECT = `
  SELECT c.*, to_char(e.starts_at AT TIME ZONE '${config.timeZone}', 'YYYY-MM-DD') AS event_day, e.title AS event_title,
         v.label AS vehicle, u.first_name, u.last_name, u.nickname
    FROM expense_claims c
    JOIN events e ON e.id = c.event_id
    JOIN users u ON u.id = c.user_id
    LEFT JOIN vehicle_types v ON v.id = c.vehicle_type_id`;

const toClaim = (r, attachments = []) => ({
  id: r.id,
  event: { id: r.event_id, title: r.event_title, day: r.event_day },
  member: { id: r.user_id, name: displayName(r) },
  kind: r.kind,
  label: r.label,
  vehicle: r.vehicle_type_id ? { id: r.vehicle_type_id, label: r.vehicle } : null,
  distanceKm: r.distance_km === null ? null : Number(r.distance_km),
  passengers: r.passengers,
  ratePerKm: r.rate_per_km === null ? null : Number(r.rate_per_km),
  amount: round(r.amount),
  notes: r.notes,
  status: r.status,
  decisionNote: r.decision_note,
  decidedAt: r.decided_at,
  entryId: r.entry_id,
  createdAt: r.created_at,
  attachments,
});

const withAttachments = async (rows, db = pool) => {
  const map = await attachmentsOf(
    rows.map((r) => r.id),
    db,
    "claim",
  );
  return rows.map((r) => toClaim(r, map.get(r.id)));
};

/** Demandes d'une prestation, ou de tout le monde ; userId limite aux demandes de ce membre. */
const listClaims = async ({ eventId, userId, status } = {}) => {
  const { rows } = await pool.query(
    `${SELECT}
      WHERE ($1::int IS NULL OR c.event_id = $1) AND ($2::int IS NULL OR c.user_id = $2) AND ($3::text IS NULL OR c.status = $3)
      ORDER BY e.starts_at DESC, c.id`,
    [eventId || null, userId || null, status || null],
  );
  return withAttachments(rows);
};

const getClaim = async (id, db = pool) => {
  const { rows } = await db.query(`${SELECT} WHERE c.id = $1`, [id]);
  if (!rows.length) throw new HttpError(404, "Demande introuvable");
  return (await withAttachments(rows, db))[0];
};

const listVehicleTypes = async () => {
  const { rows } = await pool.query(
    "SELECT id, label, rate_per_km, min_passengers, archived FROM vehicle_types ORDER BY archived, id",
  );
  return rows.map((v) => ({
    id: v.id,
    label: v.label,
    ratePerKm: Number(v.rate_per_km),
    minPassengers: v.min_passengers,
    archived: v.archived,
  }));
};

// Seuls les participants d'une prestation confirmée et commencée demandent un défraiement
const assertParticipant = async (db, eventId, userId) => {
  const { rows } = await db.query(
    `SELECT e.kind, e.status, e.starts_at <= now() AS started,
            e.truck_driver_id = $2 OR EXISTS (SELECT 1 FROM event_responses r
                                               WHERE r.event_id = e.id AND r.user_id = $2 AND r.answer = 'present') AS took_part
       FROM events e WHERE e.id = $1`,
    [eventId, userId],
  );
  const e = rows[0];
  if (!e || e.kind !== "prestation") throw new HttpError(404, "Prestation introuvable");
  if (e.status !== "confirme" || !e.started)
    throw new HttpError(409, "Les défraiements se demandent à partir du jour de la prestation");
  if (!e.took_part) throw new HttpError(403, "Seuls les membres présents à la prestation demandent un défraiement");
};

// Trajet : montant = distance × barème du véhicule, avec le nombre minimum de personnes à bord s'il y en a un
const priceTrip = async (db, { vehicleTypeId, distanceKm, passengers }) => {
  const { rows } = await db.query("SELECT label, rate_per_km, min_passengers, archived FROM vehicle_types WHERE id = $1", [
    vehicleTypeId,
  ]);
  const v = rows[0];
  if (!v || v.archived) throw new HttpError(400, "Véhicule inconnu");
  if (v.min_passengers && (passengers || 0) < v.min_passengers) {
    throw new HttpError(400, `${v.label} : remboursé à partir de ${v.min_passengers} personnes à bord`);
  }
  const rate = Number(v.rate_per_km);
  return { rate, amount: round(distanceKm * rate), defaultLabel: `Trajet en ${v.label.toLowerCase()}` };
};

// Colonnes d'une demande à partir de la saisie (trajet chiffré ici, jamais par le navigateur)
const columnsOf = async (db, data) => {
  if (data.kind === "trajet") {
    const trip = await priceTrip(db, data);
    return {
      kind: "trajet",
      label: data.label || trip.defaultLabel,
      vehicle_type_id: data.vehicleTypeId,
      distance_km: data.distanceKm,
      passengers: data.passengers || null,
      rate_per_km: trip.rate,
      amount: trip.amount,
      notes: data.notes || null,
    };
  }
  return {
    kind: "frais",
    label: data.label,
    vehicle_type_id: null,
    distance_km: null,
    passengers: null,
    rate_per_km: null,
    amount: data.amount,
    notes: data.notes || null,
  };
};

const createClaim = (data, actor) =>
  withTransaction(async (db) => {
    await assertParticipant(db, data.eventId, actor.id);
    const columns = await columnsOf(db, data);
    const keys = Object.keys(columns);
    const { rows } = await db.query(
      `INSERT INTO expense_claims (event_id, user_id, ${keys.join(", ")})
       VALUES ($1, $2, ${keys.map((_, i) => `$${i + 3}`).join(", ")}) RETURNING id`,
      [data.eventId, actor.id, ...keys.map((k) => columns[k])],
    );
    await audit(db, {
      actorId: actor.id,
      action: "expense_claim.create",
      targetType: "expense_claim",
      targetId: rows[0].id,
      details: { eventId: data.eventId, kind: columns.kind, amount: columns.amount },
    });
    return getClaim(rows[0].id, db);
  });

// Une demande se modifie ou se retire par son auteur tant qu'elle n'est pas traitée
const ownPending = async (id, actor, db = pool) => {
  const { rows } = await db.query("SELECT user_id, status FROM expense_claims WHERE id = $1 FOR UPDATE", [id]);
  if (!rows.length || rows[0].user_id !== actor.id) throw new HttpError(404, "Demande introuvable");
  if (rows[0].status !== "demandee") throw new HttpError(409, "Cette demande a déjà été traitée par la trésorerie");
};

const updateClaim = (id, data, actor) =>
  withTransaction(async (db) => {
    await ownPending(id, actor, db);
    const columns = await columnsOf(db, data);
    const keys = Object.keys(columns);
    await db.query(
      `UPDATE expense_claims SET ${keys.map((k, i) => `${k} = $${i + 1}`).join(", ")}, updated_at = now() WHERE id = $${keys.length + 1}`,
      [...keys.map((k) => columns[k]), id],
    );
    await audit(db, {
      actorId: actor.id,
      action: "expense_claim.update",
      targetType: "expense_claim",
      targetId: id,
      details: { kind: columns.kind, amount: columns.amount },
    });
    return getClaim(id, db);
  });

const deleteClaim = (id, actor) =>
  withTransaction(async (db) => {
    await ownPending(id, actor, db);
    await db.query("DELETE FROM expense_claims WHERE id = $1", [id]);
    await audit(db, { actorId: actor.id, action: "expense_claim.delete", targetType: "expense_claim", targetId: id });
  });

/** Accès d'un membre à une demande : la sienne, ou toutes avec la lecture de la trésorerie. */
const assertCanSee = (claim, actor, canReadAll) => {
  if (!canReadAll && claim.member.id !== actor.id) throw new HttpError(404, "Demande introuvable");
};

module.exports = {
  STATUSES,
  listClaims,
  getClaim,
  listVehicleTypes,
  createClaim,
  updateClaim,
  deleteClaim,
  ownPending,
  assertCanSee,
};
