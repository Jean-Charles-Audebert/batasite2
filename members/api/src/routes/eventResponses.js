const express = require("express");
const Joi = require("joi");
const { requireAuth } = require("../auth/middleware");
const { handle, validate, parseId } = require("../lib/route");
const { pool, withTransaction } = require("../db/pool");
const { PUPITRE_KEYS } = require("../lib/pupitres");
const { getEvent } = require("../events/service");
const { respond, withdraw, responsesOf } = require("../events/responses");

/**
 * Réponse du membre connecté à un événement : présent (avec le pupitre joué) ou absent.
 */
const router = express.Router({ mergeParams: true });
router.use(requireAuth);

const schema = Joi.object({
  answer: Joi.string().valid("present", "absent").required(),
  pupitre: Joi.string().valid(...PUPITRE_KEYS).allow(null),
  comment: Joi.string().trim().max(200).allow("", null),
});

const eventId = (req) => parseId(req.params.id, "Événement introuvable");

router.put(
  "/",
  handle(async (req, res) => {
    const data = validate(schema, req.body);
    const id = eventId(req);
    await withTransaction(async (db) => respond(db, await getEvent(id, db), req.member.id, data));
    res.json({ responses: await responsesOf(pool, id, req.member.id) });
  })
);

router.delete(
  "/",
  handle(async (req, res) => {
    const id = eventId(req);
    await withdraw(pool, await getEvent(id), req.member.id);
    res.json({ responses: await responsesOf(pool, id, req.member.id) });
  })
);

module.exports = { router };
