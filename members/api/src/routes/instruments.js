const express = require("express");
const Joi = require("joi");
const { HttpError } = require("../../../../shared/http");
const { requireAuth, requirePermission } = require("../auth/middleware");
const { PUPITRES, PUPITRE_KEYS } = require("../lib/pupitres");
const service = require("../instruments/service");

const router = express.Router();
router.use(requireAuth, requirePermission("instruments.read"));

const canManage = requirePermission("instruments.manage");

const parseId = (value) => {
  const id = Number.parseInt(value, 10);
  if (!Number.isInteger(id) || String(id) !== value) throw new HttpError(404, "Instrument introuvable");
  return id;
};

const validate = (schema, body) => {
  const { error, value } = schema.validate(body || {}, { stripUnknown: true });
  if (error) throw new HttpError(400, error.details[0].message);
  return value;
};

const fields = {
  code: Joi.string().trim().max(30).pattern(/^[A-Za-z0-9-]+$/).messages({
    "string.pattern.base": "Code invalide (lettres, chiffres et tirets)",
  }),
  pupitre: Joi.string().valid(...PUPITRE_KEYS),
  isPersonal: Joi.boolean(),
  weightKg: Joi.number().min(0).max(50).precision(1).allow(null),
  hasSticker: Joi.boolean(),
  hasLight: Joi.boolean(),
  observation: Joi.string().trim().max(500).allow("", null).empty("").default(null),
  outOfService: Joi.boolean(),
};

const createSchema = Joi.object({
  ...fields,
  code: fields.code.required(),
  pupitre: fields.pupitre.required(),
});
const updateSchema = Joi.object(fields).min(1).messages({ "object.min": "Aucune modification" });
const assignSchema = Joi.object({
  userId: Joi.number().integer().positive().required(),
  isPrimary: Joi.boolean().default(true),
  replace: Joi.boolean().default(false),
});

// Petit utilitaire : route asynchrone
const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    next(err);
  }
};

// GET /api/instruments : tout le parc, avec statut et détenteur
router.get(
  "/",
  handle(async (req, res) => {
    res.json({ pupitres: PUPITRES, instruments: await service.listInstruments() });
  })
);

// GET /api/instruments/:id : fiche et historique des attributions
router.get(
  "/:id",
  handle(async (req, res) => {
    res.json({ instrument: await service.getInstrument(parseId(req.params.id)) });
  })
);

// POST /api/instruments
router.post(
  "/",
  canManage,
  handle(async (req, res) => {
    const data = validate(createSchema, req.body);
    data.code = data.code.toUpperCase().replace("PERSO", "perso");
    res.status(201).json({ instrument: await service.createInstrument(data, req.member) });
  })
);

// PATCH /api/instruments/:id
router.patch(
  "/:id",
  canManage,
  handle(async (req, res) => {
    const changes = validate(updateSchema, req.body);
    if (changes.code) changes.code = changes.code.toUpperCase().replace("PERSO", "perso");
    res.json({ instrument: await service.updateInstrument(parseId(req.params.id), changes, req.member) });
  })
);

// POST /api/instruments/:id/assign { userId, isPrimary, replace }
router.post(
  "/:id/assign",
  canManage,
  handle(async (req, res) => {
    const data = validate(assignSchema, req.body);
    res.json({ instrument: await service.assignInstrument(parseId(req.params.id), data, req.member) });
  })
);

// POST /api/instruments/:id/release
router.post(
  "/:id/release",
  canManage,
  handle(async (req, res) => {
    res.json({ instrument: await service.releaseInstrument(parseId(req.params.id), req.member) });
  })
);

// POST /api/instruments/:id/primary
router.post(
  "/:id/primary",
  canManage,
  handle(async (req, res) => {
    res.json({ instrument: await service.setPrimary(parseId(req.params.id), req.member) });
  })
);

module.exports = { router };
