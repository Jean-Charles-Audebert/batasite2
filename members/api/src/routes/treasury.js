const express = require("express");
const Joi = require("joi");
const { requireAuth, requirePermission } = require("../auth/middleware");
const { handle, validate, parseId } = require("../lib/route");
const references = require("../treasury/references");

/**
 * Trésorerie : consultée par le bureau, tenue par la commission Trésorerie.
 */
const router = express.Router();
router.use(requireAuth, requirePermission("treasury.read"));
const canManage = requirePermission("treasury.manage");

const label = Joi.string().trim().min(1).max(80);
const noChange = { "object.min": "Aucune modification" };
const SCHEMAS = {
  category: {
    create: Joi.object({
      label: label.required(),
      commissionId: Joi.number().integer().positive().allow(null),
      kind: Joi.string()
        .valid(...references.KIND_KEYS)
        .required(),
    }),
    update: Joi.object({
      label,
      commissionId: Joi.number().integer().positive().allow(null),
      kind: Joi.string().valid(...references.KIND_KEYS),
      archived: Joi.boolean(),
    })
      .min(1)
      .messages(noChange),
  },
  method: {
    create: Joi.object({ label: label.required() }),
    update: Joi.object({ label, archived: Joi.boolean() }).min(1).messages(noChange),
  },
};

router.get(
  "/referentiel",
  handle(async (req, res) => res.json(await references.getReferences()))
);

// Catégories (/categories) et modes de paiement (/modes) : ajout et modification
for (const [path, type] of [
  ["categories", "category"],
  ["modes", "method"],
]) {
  router.post(
    `/${path}`,
    canManage,
    handle(async (req, res) => {
      res.status(201).json(await references.saveReference(type, null, validate(SCHEMAS[type].create, req.body), req.member));
    })
  );
  router.patch(
    `/${path}/:id`,
    canManage,
    handle(async (req, res) => {
      const id = parseId(req.params.id, "Élément introuvable");
      res.json(await references.saveReference(type, id, validate(SCHEMAS[type].update, req.body), req.member));
    })
  );
}

module.exports = { router };
