const express = require("express");
const Joi = require("joi");
const { requireAuth, requirePermission } = require("../auth/middleware");
const { handle, validate, parseId } = require("../lib/route");
const events = require("../events/service");
const { responsesOf } = require("../events/responses");
const { PUPITRES } = require("../lib/pupitres");
const { pool } = require("../db/pool");
const venues = require("../events/venues");

const router = express.Router();
router.use(requireAuth);
const canManage = requirePermission("events.manage");

// Texte facultatif : vide = absent (création) ; vide = effacé (modification)
const text = (max) => Joi.string().trim().max(max).empty("").allow(null);
const clearable = (max) => Joi.string().trim().max(max).allow("", null);
const fields = {
  kind: Joi.string().valid(...events.KIND_KEYS),
  title: Joi.string().trim().min(1).max(120),
  theme: text(120),
  startsAt: Joi.date().iso(),
  endsAt: Joi.date().iso().allow(null),
  venueId: Joi.number().integer().positive().allow(null),
  place: text(200),
  description: text(2000),
  status: Joi.string().valid("confirme", "annule"),
  accompanistsWanted: Joi.number().integer().min(0).max(99).allow(null),
};
const createSchema = Joi.object({
  ...fields,
  kind: fields.kind.required(),
  title: fields.title.required(),
  startsAt: fields.startsAt.required(),
  endsAt: fields.endsAt.greater(Joi.ref("startsAt")).messages({ "date.greater": "La fin doit suivre le début" }),
}).oxor("venueId", "place");
// En modification, seuls les champs envoyés changent ; un texte vidé est effacé
const updateSchema = Joi.object({ ...fields, place: clearable(200), theme: clearable(120), description: clearable(2000) })
  .min(1)
  .oxor("venueId", "place");

const venueFields = { name: Joi.string().trim().min(1).max(80), address: text(200), archived: Joi.boolean() };

// GET /api/events?passes=1 : agenda (à venir, ou passés)
router.get(
  "/",
  handle(async (req, res) => {
    res.json({ kinds: events.KINDS, events: await events.listEvents(req.member.id, { past: req.query.passes === "1" }) });
  })
);

// Lieux habituels (déclarés avant /:id)
router.get(
  "/venues",
  handle(async (req, res) => {
    res.json({ venues: await venues.listVenues() });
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
    res.json({ kinds: events.KINDS, pupitres: PUPITRES, event, responses: await responsesOf(pool, event.id, req.member.id) });
  })
);

router.post(
  "/",
  canManage,
  handle(async (req, res) => {
    res.status(201).json({ event: await events.createEvent(validate(createSchema, req.body), req.member) });
  })
);

router.patch(
  "/:id",
  canManage,
  handle(async (req, res) => {
    const changes = validate(updateSchema, req.body);
    for (const k of ["place", "theme", "description"]) if (changes[k] === "") changes[k] = null;
    res.json({ event: await events.updateEvent(parseId(req.params.id, "Événement introuvable"), changes, req.member) });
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

router.delete(
  "/:id",
  canManage,
  handle(async (req, res) => {
    await events.deleteEvent(parseId(req.params.id, "Événement introuvable"), req.member);
    res.json({ ok: true });
  })
);

module.exports = { router };
