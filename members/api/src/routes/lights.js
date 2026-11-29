const express = require("express");
const Joi = require("joi");
const { HttpError } = require("../../../../shared/http");
const { requireAuth, requirePermission } = require("../auth/middleware");
const { hasPermission } = require("../auth/permissions");
const service = require("../lights/service");

const router = express.Router();
router.use(requireAuth);

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    next(err);
  }
};
const canRead = requirePermission("instruments.read");
const canManage = requirePermission("instruments.manage");

const parseId = (value) => {
  const id = Number.parseInt(value, 10);
  if (!Number.isInteger(id) || String(id) !== value) throw new HttpError(404, "Équipement introuvable");
  return id;
};
const validate = (schema, body) => {
  const { error, value } = schema.validate(body || {}, { stripUnknown: true });
  if (error) throw new HttpError(400, error.details[0].message);
  return value;
};

const fields = {
  code: Joi.string().trim().max(30).pattern(/^[A-Za-z0-9-]+$/).uppercase().messages({
    "string.pattern.base": "Code invalide (lettres, chiffres et tirets)",
  }),
  type: Joi.string().valid(...service.TYPE_KEYS),
  observation: Joi.string().trim().max(500).allow("", null).empty("").default(null),
  outOfService: Joi.boolean(),
};

// GET /api/lights : tout le matériel, avec statut et emprunteur
router.get(
  "/",
  canRead,
  handle(async (req, res) => {
    res.json({ types: service.TYPES, equipment: await service.listEquipment() });
  })
);

// GET /api/lights/member/:userId : prêts en cours d'un membre (lui-même ou responsables)
router.get(
  "/member/:userId",
  handle(async (req, res) => {
    const userId = Number.parseInt(req.params.userId, 10);
    if (userId !== req.member.id && !hasPermission(req.member, "instruments.read")) {
      throw new HttpError(403, "Accès non autorisé");
    }
    res.json({ types: service.TYPES, equipment: await service.loansOf(userId) });
  })
);

// GET /api/lights/:id : fiche et historique des prêts
router.get(
  "/:id",
  canRead,
  handle(async (req, res) => {
    res.json({ equipment: await service.getEquipment(parseId(req.params.id)) });
  })
);

router.post(
  "/",
  canManage,
  handle(async (req, res) => {
    const data = validate(Joi.object({ ...fields, code: fields.code.required(), type: fields.type.required() }), req.body);
    res.status(201).json({ equipment: await service.createEquipment(data, req.member) });
  })
);

router.patch(
  "/:id",
  canManage,
  handle(async (req, res) => {
    const changes = validate(Joi.object(fields).min(1).messages({ "object.min": "Aucune modification" }), req.body);
    res.json({ equipment: await service.updateEquipment(parseId(req.params.id), changes, req.member) });
  })
);

// POST /api/lights/lend { equipmentIds, userId, instrumentId? }
router.post(
  "/lend",
  canManage,
  handle(async (req, res) => {
    const data = validate(
      Joi.object({
        equipmentIds: Joi.array().items(Joi.number().integer().positive()).min(1).max(10).required(),
        userId: Joi.number().integer().positive().required(),
        instrumentId: Joi.number().integer().positive().allow(null),
      }),
      req.body
    );
    res.json({ equipment: await service.lend(data.equipmentIds, data, req.member) });
  })
);

// POST /api/lights/lend-kit { instrumentId, userId } : kit complet adapté au pupitre
router.post(
  "/lend-kit",
  canManage,
  handle(async (req, res) => {
    const data = validate(
      Joi.object({
        instrumentId: Joi.number().integer().positive().required(),
        userId: Joi.number().integer().positive().required(),
      }),
      req.body
    );
    res.json({ equipment: await service.lendKit(data.instrumentId, data.userId, req.member) });
  })
);

// POST /api/lights/:id/return
router.post(
  "/:id/return",
  canManage,
  handle(async (req, res) => {
    res.json({ equipment: await service.giveBack(parseId(req.params.id), req.member) });
  })
);

module.exports = { router };
