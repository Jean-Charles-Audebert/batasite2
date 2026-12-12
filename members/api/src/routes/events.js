const express = require("express");
const Joi = require("joi");
const { positionSchema } = require("../lib/position");
const { weatherFor } = require("../events/weather");
const stats = require("../events/stats");
const { requireAuth, requirePermission } = require("../auth/middleware");
const { handle, validate, parseId } = require("../lib/route");
const { HttpError } = require("../../../../shared/http");
const { hasPermission } = require("../auth/permissions");
const events = require("../events/service");
const { responsesOf } = require("../events/responses");
const { PUPITRES } = require("../lib/pupitres");
const { pool } = require("../db/pool");
const venues = require("../events/venues");
const geocode = require("../events/geocode");
const { financesOf } = require("../events/finances");
const { SET_KINDS, SET_KIND_KEYS } = require("../events/sets");

const router = express.Router();
router.use(requireAuth);
const canManage = requirePermission("events.manage");

// Texte facultatif : vide = absent (création) ; vide = effacé (modification)
const text = (max) => Joi.string().trim().max(max).empty("").allow(null);
const clearable = (max) => Joi.string().trim().max(max).allow("", null);
const time = Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).messages({ "string.pattern.base": "Heure invalide" });
const fields = {
  kind: Joi.string().valid(...events.KIND_KEYS),
  title: Joi.string().trim().min(1).max(120),
  theme: text(120),
  startsAt: Joi.date().iso(),
  endsAt: Joi.date().iso().allow(null),
  venueId: Joi.number().integer().positive().allow(null),
  place: text(200),
  position: positionSchema,
  description: text(2000),
  status: Joi.string().valid(...events.STATUS_KEYS),
  accompanistsWanted: Joi.number().integer().min(0).max(99).allow(null),
  meetingTime: time.allow(null),
  departureTime: time.allow(null),
  feeAmount: Joi.number().min(0).max(999999).precision(2).allow(null),
  feeNote: text(120),
  costumeTop: text(120),
  costumeBottom: text(120),
  // Costume de pupitre (chacun porte la dotation de son pupitre), ou du texte libre
  costumePupitre: Joi.boolean(),
  meal: text(200),
  drinks: text(200),
  practicalInfo: text(2000),
  bureauNotes: text(2000),
  respondBy: Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .allow(null)
    .messages({ "string.pattern.base": "Date invalide" }),
  carpoolPoint: text(200),
  tripKm: Joi.number().positive().precision(1).max(5000).allow(null),
  parking: text(200),
  truck: Joi.boolean(),
  // Lumières aux instruments : oui, non, ou null = automatique (coucher du soleil)
  instrumentLights: Joi.boolean().allow(null),
  truckDriverId: Joi.number().integer().positive().allow(null),
  clientId: Joi.number().integer().positive().allow(null),
  clientContactId: Joi.number().integer().positive().allow(null),
};
// Textes qu'on peut vider en modification
const CLEARABLE = { place: 200, theme: 120, description: 2000, feeNote: 120, costumeTop: 120, costumeBottom: 120, meal: 200, drinks: 200, practicalInfo: 2000, bureauNotes: 2000, carpoolPoint: 200, parking: 200 };
// Un lieu habituel ou un autre lieu, pas les deux (un champ vide ou null ne compte pas)
const onePlace = (value, helpers) =>
  value.venueId && value.place ? helpers.message("Choisissez un lieu habituel ou un autre lieu, pas les deux") : value;
const createSchema = Joi.object({
  ...fields,
  kind: fields.kind.required(),
  title: fields.title.required(),
  startsAt: fields.startsAt.required(),
  endsAt: fields.endsAt.greater(Joi.ref("startsAt")).messages({ "date.greater": "La fin doit suivre le début" }),
}).custom(onePlace);
// Événements proposés par les membres : tout membre en crée, avec les seuls champs ci-dessous ;
// seuls leur auteur, les meneurs et le bureau les modifient ou les suppriment
const MEMBER_KIND = "membre";
const MEMBER_FIELDS = ["title", "startsAt", "endsAt", "venueId", "place", "position", "description"];
const othersForbidden = (schema) =>
  schema.fork(
    Object.keys(fields).filter((k) => !MEMBER_FIELDS.includes(k)),
    (s) => s.forbidden()
  );
// En modification, seuls les champs envoyés changent ; un texte vidé est effacé
const updateSchema = Joi.object({
  ...fields,
  ...Object.fromEntries(Object.entries(CLEARABLE).map(([k, max]) => [k, clearable(max)])),
})
  .min(1)
  .custom(onePlace);
const memberCreateSchema = othersForbidden(createSchema).keys({
  kind: Joi.string().valid(MEMBER_KIND).required().messages({ "any.only": "Les membres proposent des événements de membres" }),
});
const memberUpdateSchema = othersForbidden(updateSchema).keys({ kind: Joi.string().valid(MEMBER_KIND) });

const isManager = (member) => hasPermission(member, "events.manage");
// Meneurs et bureau : tous les événements ; un membre : ceux qu'il a proposés
const checkEditable = async (id, member) => {
  if (isManager(member)) return;
  const event = await events.getEvent(id);
  if (event.kind !== MEMBER_KIND || event.createdBy?.id !== member.id) {
    throw new HttpError(403, "Seuls son auteur, les meneurs et le bureau modifient cet événement");
  }
};

const venueFields = { name: Joi.string().trim().min(1).max(80), address: text(200), position: positionSchema, archived: Joi.boolean() };

// GET /api/events?passes=1 : agenda (à venir, ou passés)
router.get(
  "/",
  handle(async (req, res) => {
    const list = await events.listEvents(req.member.id, { past: req.query.passes === "1" });
    res.json({ kinds: events.KINDS, statuses: events.STATUSES, events: list.map(events.forViewer(req.member)) });
  })
);

// Lieux habituels (déclarés avant /:id)
// GET /api/events/stats : récap de la saison pour le groupe et par pupitre (tous les membres)
router.get(
  "/stats",
  handle(async (req, res) => res.json(await stats.seasonStats()))
);

// GET /api/events/stats/classement?nombre=5|10 : les plus et les moins présents, pour les meneurs et le bureau
router.get(
  "/stats/classement",
  requirePermission("events.manage"),
  handle(async (req, res) => {
    const { nombre } = validate(Joi.object({ nombre: Joi.number().valid(5, 10).default(5) }), req.query);
    res.json(await stats.ranking(nombre));
  })
);

// GET /api/events/stats/membres/:userId : présences d'un membre, pour lui-même, les meneurs et le bureau
router.get(
  "/stats/membres/:userId",
  handle(async (req, res) => {
    const userId = parseId(req.params.userId, "Membre introuvable");
    if (userId !== req.member.id && !hasPermission(req.member, "events.manage")) {
      throw new HttpError(403, "Réservé au membre, aux meneurs et au bureau");
    }
    res.json(await stats.memberStats(userId));
  })
);

// Suivi financier d'une prestation (devis, facture, trésorerie), pour le Tour et la Trésorerie
router.get(
  "/:id/finances",
  (req, res, next) =>
    ["tour.read", "treasury.read"].some((p) => hasPermission(req.member, p)) ? next() : next(new HttpError(403, "Accès non autorisé")),
  handle(async (req, res) => {
    res.json({ finances: await financesOf(parseId(req.params.id, "Événement introuvable")) });
  })
);

router.get(
  "/venues",
  handle(async (req, res) => {
    res.json({ venues: await venues.listVenues() });
  })
);

// Lieux trouvés sur la carte pour un texte (« piscine de La Rochelle »), à valider par qui crée l'événement
router.get(
  "/venues/recherche",
  canManage,
  handle(async (req, res) => {
    const { q } = validate(Joi.object({ q: Joi.string().trim().min(3).max(200).required() }), req.query);
    res.json({ places: await geocode.search(q) });
  })
);

router.post(
  "/venues",
  canManage,
  handle(async (req, res) => {
    const data = validate(Joi.object({ ...venueFields, name: venueFields.name.required() }), req.body);
    res.status(201).json({ venue: await venues.createVenue(data, req.member) });
  })
);

router.patch(
  "/venues/:id",
  canManage,
  handle(async (req, res) => {
    const changes = validate(Joi.object({ ...venueFields, address: clearable(200) }).min(1), req.body);
    if (changes.address === "") changes.address = null;
    res.json({ venue: await venues.updateVenue(parseId(req.params.id, "Lieu introuvable"), changes, req.member) });
  })
);

router.get(
  "/:id",
  handle(async (req, res) => {
    const event = await events.getEvent(parseId(req.params.id, "Événement introuvable"));
    res.json({
      kinds: events.KINDS,
      statuses: events.STATUSES,
      setKinds: SET_KINDS,
      pupitres: PUPITRES,
      event: events.forViewer(req.member)(event),
      responses: await responsesOf(pool, event.id, req.member.id),
    });
  })
);

router.post(
  "/",
  handle(async (req, res) => {
    const data = validate(isManager(req.member) ? createSchema : memberCreateSchema, req.body);
    res.status(201).json({ event: await events.createEvent(data, req.member) });
  })
);

// GET /api/events/:id/meteo : à part, pour ne pas retarder la fiche
router.get(
  "/:id/meteo",
  handle(async (req, res) => {
    const event = await events.getEvent(parseId(req.params.id, "Événement introuvable"));
    res.json({ weather: await weatherFor(event) });
  })
);

router.patch(
  "/:id",
  handle(async (req, res) => {
    const id = parseId(req.params.id, "Événement introuvable");
    await checkEditable(id, req.member);
    const changes = validate(isManager(req.member) ? updateSchema : memberUpdateSchema, req.body);
    for (const k of Object.keys(CLEARABLE)) if (changes[k] === "") changes[k] = null;
    res.json({ event: await events.updateEvent(id, changes, req.member) });
  })
);

// PUT /api/events/:id/leaders : meneurs dans l'ordre, membres ({ userId }) ou noms libres ({ name })
const leaderSchema = Joi.object({
  leaders: Joi.array()
    .items(Joi.object({ userId: Joi.number().integer().positive(), name: Joi.string().trim().min(1).max(80) }).xor("userId", "name"))
    .max(10)
    .required(),
});
router.put(
  "/:id/leaders",
  canManage,
  handle(async (req, res) => {
    const { leaders } = validate(leaderSchema, req.body);
    res.json({ event: await events.setLeaders(parseId(req.params.id, "Événement introuvable"), leaders, req.member) });
  })
);

// PUT /api/events/:id/sets : programme complet, rangé par horaire
const setSchema = Joi.object({
  sets: Joi.array()
    .items(
      Joi.object({
        startTime: time.required(),
        endTime: time.allow(null, ""),
        kind: Joi.string().valid(...SET_KIND_KEYS).required(),
        place: Joi.string().trim().max(200).allow(null, ""),
      }).custom((s, helpers) => (s.endTime && s.endTime <= s.startTime ? helpers.message("La fin d'un passage doit suivre son début") : s))
    )
    .max(20)
    .required(),
});
router.put(
  "/:id/sets",
  canManage,
  handle(async (req, res) => {
    const { sets } = validate(setSchema, req.body);
    res.json({ event: await events.setSets(parseId(req.params.id, "Événement introuvable"), sets, req.member) });
  })
);

router.delete(
  "/:id",
  handle(async (req, res) => {
    const id = parseId(req.params.id, "Événement introuvable");
    await checkEditable(id, req.member);
    await events.deleteEvent(id, req.member);
    res.json({ ok: true });
  })
);

module.exports = { router };
