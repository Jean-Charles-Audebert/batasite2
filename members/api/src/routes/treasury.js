const express = require("express");
const Joi = require("joi");
const { requireAuth, requirePermission } = require("../auth/middleware");
const { handle, validate, parseId } = require("../lib/route");
const references = require("../treasury/references");
const accounts = require("../treasury/accounts");
const transfers = require("../treasury/transfers");
const { listPrestations } = require("../treasury/prestations");
const { HttpError } = require("../../../../shared/http");
const { fiscalYearOf, isFiscalYear } = require("../treasury/fiscalYear");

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
  vehicle: {
    create: Joi.object({
      label: label.required(),
      ratePerKm: Joi.number().positive().precision(3).max(10).required(),
      minPassengers: Joi.number().integer().min(1).max(9).allow(null),
    }),
    update: Joi.object({
      label,
      ratePerKm: Joi.number().positive().precision(3).max(10),
      minPassengers: Joi.number().integer().min(1).max(9).allow(null),
      archived: Joi.boolean(),
    })
      .min(1)
      .messages(noChange),
  },
};

router.get(
  "/referentiel",
  handle(async (req, res) => res.json(await references.getReferences())),
);

// Catégories (/categories), modes de paiement (/modes) et barème des véhicules (/vehicules) : ajout et modification
for (const [path, type] of [
  ["categories", "category"],
  ["modes", "method"],
  ["vehicules", "vehicle"],
]) {
  router.post(
    `/${path}`,
    canManage,
    handle(async (req, res) => {
      res.status(201).json(await references.saveReference(type, null, validate(SCHEMAS[type].create, req.body), req.member));
    }),
  );
  router.patch(
    `/${path}/:id`,
    canManage,
    handle(async (req, res) => {
      const id = parseId(req.params.id, "Élément introuvable");
      res.json(await references.saveReference(type, id, validate(SCHEMAS[type].update, req.body), req.member));
    }),
  );
}

// ------------------------------------------------------------------ Comptes et soldes
const money = Joi.number().precision(2).min(-99999999).max(99999999);
const accountCreate = Joi.object({
  label: label.required(),
  openingBalance: money.required(),
  openingOn: Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .required(),
  isDefault: Joi.boolean(),
});
const accountUpdate = Joi.object({
  label,
  openingBalance: money,
  openingOn: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/),
  isDefault: Joi.boolean().valid(true),
  archived: Joi.boolean(),
})
  .min(1)
  .messages(noChange);

// Exercice demandé (?exercice=), l'exercice en cours par défaut
const yearOf = (req) => {
  const fiscalYear = req.query.exercice || fiscalYearOf(new Date());
  if (!isFiscalYear(fiscalYear)) throw new HttpError(400, "Exercice invalide");
  return fiscalYear;
};

// Soldes des comptes sur un exercice
router.get(
  "/comptes",
  handle(async (req, res) => res.json(await accounts.listAccounts(yearOf(req)))),
);

// Solde de chaque prestation de l'exercice
router.get(
  "/prestations",
  handle(async (req, res) => res.json(await listPrestations(yearOf(req)))),
);

router.post(
  "/comptes",
  canManage,
  handle(async (req, res) => {
    await accounts.saveAccount(null, validate(accountCreate, req.body), req.member);
    res.status(201).json(await references.getReferences());
  }),
);

router.patch(
  "/comptes/:id",
  canManage,
  handle(async (req, res) => {
    await accounts.saveAccount(parseId(req.params.id, "Compte introuvable"), validate(accountUpdate, req.body), req.member);
    res.json(await references.getReferences());
  }),
);

// Virements internes entre comptes
const transferSchema = Joi.object({
  fromAccountId: Joi.number().integer().positive().required(),
  toAccountId: Joi.number().integer().positive().required(),
  amount: Joi.number().positive().precision(2).max(99999999).required(),
  day: Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .required(),
  label: Joi.string().trim().max(160).allow(""),
});

router.post(
  "/virements",
  canManage,
  handle(async (req, res) => {
    await transfers.createTransfer(validate(transferSchema, req.body), req.member);
    res.status(201).end();
  }),
);

router.delete(
  "/virements/:id",
  canManage,
  handle(async (req, res) => {
    await transfers.deleteTransfer(parseId(req.params.id, "Virement introuvable"), req.member);
    res.status(204).end();
  }),
);

module.exports = { router };
