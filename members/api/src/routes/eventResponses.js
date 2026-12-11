const express = require("express");
const Joi = require("joi");
const { requireAuth, requirePermission } = require("../auth/middleware");
const { handle, validate, parseId } = require("../lib/route");
const { pool, withTransaction } = require("../db/pool");
const { PUPITRE_KEYS } = require("../lib/pupitres");
const { getEvent } = require("../events/service");
const { respond, withdraw, responsesOf, addGuest, removeGuest, correctResponse } = require("../events/responses");

/**
 * Réponse du membre connecté à un événement : présent (avec le pupitre joué, ou en accompagnant)
 * ou absent ; invités extérieurs d'une prestation. Chaque appel renvoie les présences à jour.
 */
const router = express.Router({ mergeParams: true });
router.use(requireAuth);

const schema = Joi.object({
  answer: Joi.string().valid("present", "absent").required(),
  pupitre: Joi.string().valid(...PUPITRE_KEYS).allow(null),
  accompanies: Joi.boolean(),
  comment: Joi.string().trim().max(200).allow("", null),
});

const eventId = (req) => parseId(req.params.id, "Événement introuvable");

const reply = async (res, id, member) => res.json({ responses: await responsesOf(pool, id, member.id) });

router.put(
  "/reponse",
  handle(async (req, res) => {
    const data = validate(schema, req.body);
    const id = eventId(req);
    await withTransaction(async (db) => respond(db, await getEvent(id, db), req.member.id, data));
    await reply(res, id, req.member);
  })
);

router.delete(
  "/reponse",
  handle(async (req, res) => {
    const id = eventId(req);
    await withdraw(pool, await getEvent(id), req.member.id);
    await reply(res, id, req.member);
  })
);

// PUT /api/events/:id/reponses/:userId : correction des présences par les meneurs et le bureau
const correctionSchema = Joi.object({
  answer: Joi.string().valid("present", "absent").allow(null).required(),
  pupitre: Joi.string().valid(...PUPITRE_KEYS).allow(null),
  accompanies: Joi.boolean(),
});
router.put(
  "/reponses/:userId",
  requirePermission("events.manage"),
  handle(async (req, res) => {
    const data = validate(correctionSchema, req.body);
    const id = eventId(req);
    const userId = parseId(req.params.userId, "Membre introuvable");
    await withTransaction(async (db) => correctResponse(db, await getEvent(id, db), userId, data, req.member));
    await reply(res, id, req.member);
  })
);

const guestSchema = Joi.object({ name: Joi.string().trim().min(1).max(80).required() });

router.post(
  "/invites",
  handle(async (req, res) => {
    const { name } = validate(guestSchema, req.body);
    const id = eventId(req);
    await addGuest(pool, await getEvent(id), req.member, name);
    await reply(res, id, req.member);
  })
);

router.delete(
  "/invites/:guestId",
  handle(async (req, res) => {
    const id = eventId(req);
    await removeGuest(pool, await getEvent(id), req.member, parseId(req.params.guestId, "Invité introuvable"));
    await reply(res, id, req.member);
  })
);

module.exports = { router };
