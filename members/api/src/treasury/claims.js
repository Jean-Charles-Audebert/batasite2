/**
 * Demandes de défraiement. Un membre qui a joué une prestation (présent, ou chauffeur du camion) demande, à partir
 * du jour de la prestation, le remboursement d'un trajet ou d'un frais. Il ne saisit pas les km d'un trajet :
 * ce sont ceux que le bureau a fixés sur la prestation (aller-retour depuis le point de covoiturage) ; à défaut,
 * la trésorerie les fixe, et ses km priment ensuite. Le montant suit le barème du véhicule, figé au jour de la
 * demande. Tant qu'elle n'est pas traitée, le membre la modifie, la retire et y joint ses justificatifs.
 * La trésorerie voit toutes les demandes et peut en établir une pour un membre, même hors prestation.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");
const { displayName } = require("../auth/permissions");
const { attachmentsOf } = require("./attachments");
const { config } = require("../config");
const { notify, flushOutboxLater } = require("../notifications/service");

const STATUSES = Object.freeze([
  { key: "demandee", label: "Demandée" },
  { key: "validee", label: "Validée" },
  { key: "refusee", label: "Refusée" },
]);

const round = (n) => Math.round(Number(n) * 100) / 100;
const numberOrNull = (n) => (n === null ? null : Number(n));

const SELECT = `
  SELECT c.*, to_char(e.starts_at AT TIME ZONE '${config.timeZone}', 'YYYY-MM-DD') AS event_day, e.title AS event_title,
         e.trip_km, v.label AS vehicle, u.first_name, u.last_name, u.nickname
    FROM expense_claims c
    LEFT JOIN events e ON e.id = c.event_id
    JOIN users u ON u.id = c.user_id
    LEFT JOIN vehicle_types v ON v.id = c.vehicle_type_id`;

const toClaim = (r, attachments = []) => ({
  id: r.id,
  event: r.event_id ? { id: r.event_id, title: r.event_title, day: r.event_day, tripKm: numberOrNull(r.trip_km) } : null,
  member: { id: r.user_id, name: displayName(r) },
  kind: r.kind,
  label: r.label,
  vehicle: r.vehicle_type_id ? { id: r.vehicle_type_id, label: r.vehicle } : null,
  distanceKm: numberOrNull(r.distance_km),
  kmByTreasury: r.km_by_treasury,
  // Établie par la trésorerie pour le membre : lui n'y joint que ses justificatifs
  byTreasury: Boolean(r.created_by) && r.created_by !== r.user_id,
  passengers: r.passengers,
  ratePerKm: numberOrNull(r.rate_per_km),
  amount: r.amount === null ? null : round(r.amount),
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
      ORDER BY coalesce(e.starts_at, c.created_at) DESC, c.id`,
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

// Seuls les participants d'une prestation confirmée et commencée demandent un défraiement ; retourne ses km
const assertParticipant = async (db, eventId, userId) => {
  const { rows } = await db.query(
    `SELECT e.kind, e.status, e.trip_km, e.starts_at <= now() AS started,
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
  return numberOrNull(e.trip_km);
};

// Km d'une prestation (pour une demande établie par la trésorerie, ou modifiée par son auteur)
const eventKm = async (db, eventId) => {
  if (!eventId) return null;
  const { rows } = await db.query("SELECT kind, trip_km FROM events WHERE id = $1", [eventId]);
  if (rows[0]?.kind !== "prestation") throw new HttpError(400, "Prestation introuvable");
  return numberOrNull(rows[0].trip_km);
};

// Trajet : barème du véhicule, avec le nombre minimum de personnes à bord s'il y en a un
const vehicleRate = async (db, { vehicleTypeId, passengers }) => {
  const { rows } = await db.query("SELECT label, rate_per_km, min_passengers, archived FROM vehicle_types WHERE id = $1", [
    vehicleTypeId,
  ]);
  const v = rows[0];
  if (!v || v.archived) throw new HttpError(400, "Véhicule inconnu");
  if (v.min_passengers && (passengers || 0) < v.min_passengers) {
    throw new HttpError(400, `${v.label} : remboursé à partir de ${v.min_passengers} personnes à bord`);
  }
  return { rate: Number(v.rate_per_km), defaultLabel: `Trajet en ${v.label.toLowerCase()}` };
};

const tripAmount = (km, rate) => (km ? round(km * rate) : null);

// Colonnes d'une demande à partir de la saisie et des km retenus (trajet chiffré ici, jamais par le navigateur)
const columnsOf = async (db, data, km) => {
  if (data.kind === "trajet") {
    const { rate, defaultLabel } = await vehicleRate(db, data);
    return {
      kind: "trajet",
      label: data.label || defaultLabel,
      vehicle_type_id: data.vehicleTypeId,
      distance_km: km,
      passengers: data.passengers || null,
      rate_per_km: rate,
      amount: tripAmount(km, rate),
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

const insertClaim = async (db, columns, actor) => {
  const keys = Object.keys(columns);
  const { rows } = await db.query(
    `INSERT INTO expense_claims (${keys.join(", ")}, created_by)
     VALUES (${keys.map((_, i) => `$${i + 1}`).join(", ")}, $${keys.length + 1}) RETURNING id`,
    [...keys.map((k) => columns[k]), actor.id],
  );
  await audit(db, {
    actorId: actor.id,
    action: "expense_claim.create",
    targetType: "expense_claim",
    targetId: rows[0].id,
    details: { eventId: columns.event_id, userId: columns.user_id, kind: columns.kind, amount: columns.amount },
  });
  return getClaim(rows[0].id, db);
};

/** Demande d'un membre pour une prestation qu'il a jouée ; les km du trajet sont ceux de la prestation. */
const createClaim = (data, actor) =>
  withTransaction(async (db) => {
    const km = await assertParticipant(db, data.eventId, actor.id);
    const columns = await columnsOf(db, data, km);
    return insertClaim(db, { event_id: data.eventId, user_id: actor.id, ...columns }, actor);
  });

/** Demande établie par la trésorerie pour un membre, rattachée ou non à une prestation ; ses km priment. */
const createClaimFor = ({ userId, eventId, distanceKm, ...data }, actor) =>
  withTransaction(async (db) => {
    const { rows } = await db.query("SELECT 1 FROM users WHERE id = $1", [userId]);
    if (!rows.length) throw new HttpError(400, "Membre inconnu");
    const km = distanceKm || (await eventKm(db, eventId));
    if (data.kind === "trajet" && !km) throw new HttpError(400, "Indiquez les km aller-retour du trajet");
    const columns = await columnsOf(db, data, km);
    const claim = await insertClaim(
      db,
      { event_id: eventId || null, user_id: userId, km_by_treasury: Boolean(distanceKm), ...columns },
      actor,
    );
    // Le membre est prévenu : la demande apparaît dans « Mes défraiements »
    await notify(db, [{ id: userId }], {
      type: "expense_claim.created",
      title: "Défraiement établi par la trésorerie",
      body: `${claim.label}${claim.event ? ` (${claim.event.title})` : ""} : demande à votre nom, en attente de validation.`,
      link: "/moi/defraiements",
    });
    flushOutboxLater();
    return claim;
  });

// Une demande se modifie ou se retire par son auteur tant qu'elle n'est pas traitée
const ownPending = async (id, actor, db = pool) => {
  const { rows } = await db.query("SELECT * FROM expense_claims WHERE id = $1 FOR UPDATE", [id]);
  if (!rows.length || rows[0].user_id !== actor.id) throw new HttpError(404, "Demande introuvable");
  if (rows[0].status !== "demandee") throw new HttpError(409, "Cette demande a déjà été traitée par la trésorerie");
  return rows[0];
};

// Modifier ou retirer : seulement une demande faite par soi-même
const ownMade = async (id, actor, db) => {
  const current = await ownPending(id, actor, db);
  if (current.created_by && current.created_by !== current.user_id) {
    throw new HttpError(409, "Demande établie par la trésorerie : demandez-lui de la modifier");
  }
  return current;
};

const updateClaim = (id, data, actor) =>
  withTransaction(async (db) => {
    const current = await ownMade(id, actor, db);
    // Les km fixés par la trésorerie restent ; sinon, ceux de la prestation
    const km = current.km_by_treasury ? numberOrNull(current.distance_km) : await eventKm(db, current.event_id);
    const columns = await columnsOf(db, data, km);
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

/** La trésorerie fixe (ou corrige) les km d'un trajet en attente ; ils priment ensuite sur ceux de la prestation. */
const setClaimKm = (id, distanceKm, actor) =>
  withTransaction(async (db) => {
    const { rows } = await db.query("SELECT kind, status, rate_per_km FROM expense_claims WHERE id = $1 FOR UPDATE", [id]);
    if (!rows.length) throw new HttpError(404, "Demande introuvable");
    if (rows[0].kind !== "trajet") throw new HttpError(400, "Seul un trajet se compte en km");
    if (rows[0].status !== "demandee") throw new HttpError(409, "Cette demande a déjà été traitée : rouvrez-la d'abord");
    await db.query(
      "UPDATE expense_claims SET distance_km = $1, amount = $2, km_by_treasury = true, updated_at = now() WHERE id = $3",
      [distanceKm, tripAmount(distanceKm, Number(rows[0].rate_per_km)), id],
    );
    await audit(db, {
      actorId: actor.id,
      action: "expense_claim.km",
      targetType: "expense_claim",
      targetId: id,
      details: { distanceKm },
    });
    return getClaim(id, db);
  });

/** Nouvelle distance d'une prestation : les trajets en attente dont la trésorerie n'a pas fixé les km la suivent. */
const followEventDistance = (db, eventId, km) =>
  db.query(
    `UPDATE expense_claims
        SET distance_km = $2::numeric, amount = round($2::numeric * rate_per_km, 2), updated_at = now()
      WHERE event_id = $1 AND kind = 'trajet' AND status = 'demandee' AND NOT km_by_treasury`,
    [eventId, km],
  );

const deleteClaim = (id, actor) =>
  withTransaction(async (db) => {
    await ownMade(id, actor, db);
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
  createClaimFor,
  updateClaim,
  setClaimKm,
  followEventDistance,
  deleteClaim,
  ownPending,
  assertCanSee,
};
