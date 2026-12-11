/**
 * Agenda : événements de l'association (répétitions, prestations, autres), visibles par tous les membres.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { config } = require("../config");
const { displayName, hasPermission } = require("../auth/permissions");
const { audit } = require("../lib/audit");
const { leadersOf, replaceLeaders } = require("./leaders");
const { summariesOf } = require("./responses");
const { setsOf, replaceSets } = require("./sets");
const { notifyCreated } = require("./notifications");
const { checkEventClient } = require("../tour/clients");
const { followEventDistance } = require("../treasury/claims");
const { deletesAt } = require("./cleanup");
const { expandPosition, positionOf } = require("../lib/position");
const { sunset } = require("../lib/sun");
const { flushOutboxLater } = require("../notifications/service");

const KINDS = Object.freeze([
  { key: "repetition", label: "Répétition" },
  { key: "prestation", label: "Prestation" },
  { key: "autre", label: "Autre" },
  { key: "membre", label: "Proposé par un membre" },
]);
const KIND_KEYS = KINDS.map((k) => k.key);

const SELECT = `
  SELECT e.*, to_char(e.respond_by, 'YYYY-MM-DD') AS respond_by_day, v.name AS venue_name, v.address AS venue_address, v.latitude AS venue_latitude, v.longitude AS venue_longitude, s.title AS series_title,
         u.first_name, u.last_name, u.nickname,
         td.first_name AS driver_first_name, td.last_name AS driver_last_name, td.nickname AS driver_nickname,
         ct.name AS costume_top_collection, cb.name AS costume_bottom_collection,
         cl.name AS client_name, cc.name AS contact_name, cc.role AS contact_role, cc.phone AS contact_phone, cc.email AS contact_email
    FROM events e
    LEFT JOIN clients cl ON cl.id = e.client_id
    LEFT JOIN client_contacts cc ON cc.id = e.client_contact_id
    LEFT JOIN venues v ON v.id = e.venue_id
    LEFT JOIN event_series s ON s.id = e.series_id
    LEFT JOIN users u ON u.id = e.created_by
    LEFT JOIN users td ON td.id = e.truck_driver_id
    LEFT JOIN costume_collections ct ON ct.id = e.costume_top_collection_id
    LEFT JOIN costume_collections cb ON cb.id = e.costume_bottom_collection_id`;

// Statuts : « à confirmer » sert à recueillir les dispos d'une prestation ; « sans suite » la clôt sans qu'elle ait lieu
const STATUSES = Object.freeze([
  { key: "a_confirmer", label: "À confirmer" },
  { key: "confirme", label: "Confirmé" },
  { key: "annule", label: "Annulé" },
  { key: "sans_suite", label: "Sans suite" },
]);
const STATUS_KEYS = STATUSES.map((s) => s.key);

const hhmm = (time) => (time ? time.slice(0, 5) : null);

// Prestation : les membres ne modifient plus leur réponse à partir de J-n (config.responseLockDays)
const DAY = 24 * 60 * 60 * 1000;
const locksAt = (row) => (row.kind === "prestation" ? new Date(row.starts_at.getTime() - config.responseLockDays * DAY) : null);

// Lumières aux instruments : forcées par le bureau, sinon si la prestation finit après le coucher du soleil au lieu
// de jeu (fin inconnue : 2 h après le début)
const PLAY_MS = 2 * 3600 * 1000;
const instrumentLights = (row) => {
  if (row.kind !== "prestation") return null;
  if (row.instrument_lights !== null) return { forced: row.instrument_lights, needed: row.instrument_lights };
  const position =
    positionOf(row.latitude, row.longitude) || positionOf(row.venue_latitude, row.venue_longitude) || config.orgPosition;
  const end = row.ends_at || new Date(row.starts_at.getTime() + PLAY_MS);
  const dusk = sunset(row.starts_at, position);
  return { forced: null, needed: Boolean(dusk) && end > dusk };
};

const toEvent = (row) => ({
  id: row.id,
  kind: row.kind,
  title: row.title,
  theme: row.theme,
  series: row.series_id ? { id: row.series_id, title: row.series_title } : null,
  startsAt: row.starts_at,
  respondBy: row.respond_by_day,
  locksAt: locksAt(row),
  deletesAt: deletesAt(row),
  endsAt: row.ends_at,
  venue: row.venue_id
    ? { id: row.venue_id, name: row.venue_name, address: row.venue_address, position: positionOf(row.venue_latitude, row.venue_longitude) }
    : null,
  place: row.place,
  position: positionOf(row.latitude, row.longitude),
  description: row.description,
  status: row.status,
  accompanistsWanted: row.accompanists_wanted,
  meetingTime: hhmm(row.meeting_time),
  departureTime: hhmm(row.departure_time),
  feeAmount: row.fee_amount === null ? null : Number(row.fee_amount),
  tripKm: row.trip_km === null ? null : Number(row.trip_km),
  feeNote: row.fee_note,
  costumeTop: row.costume_top,
  costumeBottom: row.costume_bottom,
  // Haut et bas choisis dans les collections (les pièces dépendent de la variante de chacun)
  costumeTopCollection: row.costume_top_collection_id ? { id: row.costume_top_collection_id, name: row.costume_top_collection } : null,
  costumeBottomCollection: row.costume_bottom_collection_id
    ? { id: row.costume_bottom_collection_id, name: row.costume_bottom_collection }
    : null,
  meal: row.meal,
  drinks: row.drinks,
  practicalInfo: row.practical_info,
  bureauNotes: row.bureau_notes,
  carpoolPoint: row.carpool_point,
  parking: row.parking,
  truck: row.truck,
  instrumentLights: instrumentLights(row),
  truckDriver: row.truck_driver_id
    ? {
        id: row.truck_driver_id,
        displayName: displayName({ first_name: row.driver_first_name, last_name: row.driver_last_name, nickname: row.driver_nickname }),
      }
    : null,
  createdBy: row.created_by ? { id: row.created_by, displayName: displayName(row) } : null,
  // Client de la prestation, et son contact qui organise sur place (coordonnées réservées au bureau et aux meneurs)
  client: row.client_id ? { id: row.client_id, name: row.client_name } : null,
  organizer: row.client_contact_id
    ? { id: row.client_contact_id, name: row.contact_name, role: row.contact_role, phone: row.contact_phone, email: row.contact_email }
    : null,
});

// Événements complets : ligne de base et meneurs
const withLeaders = async (db, rows) => {
  const leaders = await leadersOf(db, rows.map((r) => r.id));
  return rows.map((r) => ({ ...toEvent(r), leaders: leaders.get(r.id) }));
};

// À venir : du début de la journée, dans l'ordre ; passés : les plus récents d'abord.
// Chaque événement porte le résumé des réponses (présents, absents, celle du membre qui consulte).
const listEvents = async (viewerId, { past = false } = {}) => {
  const { rows } = await pool.query(
    past
      ? `${SELECT} WHERE e.starts_at < date_trunc('day', now()) ORDER BY e.starts_at DESC LIMIT 100`
      : `${SELECT} WHERE e.starts_at >= date_trunc('day', now()) ORDER BY e.starts_at LIMIT 200`
  );
  const [list, summaries] = await Promise.all([withLeaders(pool, rows), summariesOf(pool, rows.map((r) => r.id), viewerId)]);
  return list.map((e) => ({ ...e, responses: summaries.get(e.id) }));
};

// Flux d'abonnement : les deux derniers mois et tout l'avenir
const listForCalendar = async () => {
  const { rows } = await pool.query(`${SELECT} WHERE e.starts_at >= now() - interval '60 days' ORDER BY e.starts_at LIMIT 1000`);
  return withLeaders(pool, rows);
};

const getEvent = async (id, db = pool) => {
  const { rows } = await db.query(`${SELECT} WHERE e.id = $1`, [id]);
  if (!rows.length) throw new HttpError(404, "Événement introuvable");
  const [event] = await withLeaders(db, rows);
  return { ...event, sets: await setsOf(db, id) };
};

const setLeaders = (id, leaders, actor) =>
  withTransaction(async (db) => {
    await getEvent(id, db);
    await replaceLeaders(db, id, leaders);
    await audit(db, { actorId: actor.id, action: "event.leaders", targetType: "event", targetId: id, details: { count: leaders.length } });
    return getEvent(id, db);
  });

const setSets = (id, sets, actor) =>
  withTransaction(async (db) => {
    await getEvent(id, db);
    await replaceSets(db, id, sets);
    await audit(db, { actorId: actor.id, action: "event.sets", targetType: "event", targetId: id, details: { count: sets.length } });
    return getEvent(id, db);
  });

const COLUMNS = {
  kind: "kind",
  title: "title",
  theme: "theme",
  startsAt: "starts_at",
  endsAt: "ends_at",
  venueId: "venue_id",
  place: "place",
  latitude: "latitude",
  longitude: "longitude",
  description: "description",
  status: "status",
  accompanistsWanted: "accompanists_wanted",
  meetingTime: "meeting_time",
  departureTime: "departure_time",
  feeAmount: "fee_amount",
  feeNote: "fee_note",
  costumeTop: "costume_top",
  costumeBottom: "costume_bottom",
  costumeTopCollectionId: "costume_top_collection_id",
  costumeBottomCollectionId: "costume_bottom_collection_id",
  meal: "meal",
  drinks: "drinks",
  practicalInfo: "practical_info",
  bureauNotes: "bureau_notes",
  respondBy: "respond_by",
  carpoolPoint: "carpool_point",
  parking: "parking",
  truck: "truck",
  instrumentLights: "instrument_lights",
  truckDriverId: "truck_driver_id",
  clientId: "client_id",
  clientContactId: "client_contact_id",
  tripKm: "trip_km",
};

const checkVenue = async (db, venueId) => {
  if (!venueId) return;
  const { rows } = await db.query("SELECT 1 FROM venues WHERE id = $1", [venueId]);
  if (!rows.length) throw new HttpError(400, "Lieu inconnu");
};

const checkCostumes = async (db, data) => {
  const ids = [data.costumeTopCollectionId, data.costumeBottomCollectionId].filter(Boolean);
  if (!ids.length) return;
  const { rows } = await db.query("SELECT COUNT(DISTINCT id)::int AS n FROM costume_collections WHERE id = ANY($1)", [ids]);
  if (rows[0].n !== new Set(ids).size) throw new HttpError(400, "Collection de costumes inconnue");
};

// La date limite de réponse précède le jour de l'événement (comparées en dates AAAA-MM-JJ, heure de l'association)
const checkRespondBy = (respondBy, startsAt) => {
  const day = new Date(startsAt).toLocaleDateString("sv-SE", { timeZone: config.timeZone });
  if (respondBy && respondBy >= day) throw new HttpError(400, "La date limite de réponse doit précéder l'événement");
};

// Chauffeur du camion : un membre actif ; sans camion, pas de chauffeur
const checkTruck = async (db, data, current) => {
  if (data.truck === false) data.truckDriverId = null;
  if (!data.truckDriverId) return;
  if (!("truck" in data ? data.truck : current?.truck)) throw new HttpError(400, "Un chauffeur suppose qu'un camion est prévu");
  const { rows } = await db.query("SELECT 1 FROM users WHERE id = $1 AND status = 'actif'", [data.truckDriverId]);
  if (!rows.length) throw new HttpError(400, "Chauffeur inconnu ou inactif");
};

// Création : les e-mails immédiats des notifications partent une fois la transaction validée
const createEvent = async (input, actor) => {
  const data = expandPosition(input);
  // La position d'un événement ne concerne que son lieu ponctuel
  if (data.venueId) Object.assign(data, { latitude: null, longitude: null });
  const event = await withTransaction(async (db) => {
    await checkVenue(db, data.venueId);
    await checkCostumes(db, data);
    await checkTruck(db, data);
    await checkEventClient(db, data.clientId, data.clientContactId);
    checkRespondBy(data.respondBy, data.startsAt);
    const keys = Object.keys(COLUMNS).filter((k) => k in data);
    const { rows } = await db.query(
      `INSERT INTO events (${keys.map((k) => COLUMNS[k]).join(", ")}, created_by)
       VALUES (${keys.map((_, i) => `$${i + 1}`).join(", ")}, $${keys.length + 1}) RETURNING id`,
      [...keys.map((k) => data[k]), actor.id]
    );
    await audit(db, { actorId: actor.id, action: "event.create", targetType: "event", targetId: rows[0].id });
    const created = await getEvent(rows[0].id, db);
    await notifyCreated(db, created, actor);
    return created;
  });
  flushOutboxLater();
  return event;
};

const updateEvent = (id, input, actor) =>
  withTransaction(async (db) => {
    const changes = expandPosition(input);
    const current = await getEvent(id, db);
    await checkVenue(db, changes.venueId);
    await checkCostumes(db, changes);
    await checkTruck(db, changes, current);
    // Changer de client retire l'organisateur de l'ancien
    const clientId = "clientId" in changes ? changes.clientId : current.client?.id;
    if ("clientId" in changes && !("clientContactId" in changes) && clientId !== current.client?.id) changes.clientContactId = null;
    await checkEventClient(db, clientId, "clientContactId" in changes ? changes.clientContactId : current.organizer?.id);
    checkRespondBy("respondBy" in changes ? changes.respondBy : current.respondBy, changes.startsAt || current.startsAt);
    // Un lieu habituel et un lieu ponctuel s'excluent
    if (changes.venueId) Object.assign(changes, { place: null, latitude: null, longitude: null });
    if (changes.place) changes.venueId = null;
    const startsAt = changes.startsAt || current.startsAt;
    const endsAt = "endsAt" in changes ? changes.endsAt : current.endsAt;
    if (endsAt && new Date(endsAt) <= new Date(startsAt)) throw new HttpError(400, "La fin doit suivre le début");

    const keys = Object.keys(COLUMNS).filter((k) => k in changes);
    if (keys.length) {
      await db.query(
        `UPDATE events SET ${keys.map((k, i) => `${COLUMNS[k]} = $${i + 2}`).join(", ")}, updated_at = now() WHERE id = $1`,
        [id, ...keys.map((k) => changes[k])]
      );
    }
    // Les trajets en attente suivent la distance de la prestation (sauf km fixés par la trésorerie)
    if ("tripKm" in changes) await followEventDistance(db, id, changes.tripKm);
    await audit(db, { actorId: actor.id, action: "event.update", targetType: "event", targetId: id, details: changes });
    return getEvent(id, db);
  });

const deleteEvent = (id, actor) =>
  withTransaction(async (db) => {
    const { rowCount } = await db.query("DELETE FROM events WHERE id = $1", [id]);
    if (!rowCount) throw new HttpError(404, "Événement introuvable");
    await audit(db, { actorId: actor.id, action: "event.delete", targetType: "event", targetId: id });
  });

// Les notes du bureau ne sont lues que par les meneurs et le bureau
const forViewer = (member) => (event) => {
  const visible = hasPermission(member, "events.manage") ? event : { ...event, bureauNotes: undefined };
  const seesContact = hasPermission(member, "events.manage") || hasPermission(member, "tour.read");
  return seesContact || !visible.organizer ? visible : { ...visible, organizer: { id: visible.organizer.id, name: visible.organizer.name, role: visible.organizer.role } };
};

module.exports = { KINDS, KIND_KEYS, STATUSES, STATUS_KEYS, forViewer, listEvents, listForCalendar, getEvent, createEvent, updateEvent, deleteEvent, setLeaders, setSets };
