const express = require("express");
const Joi = require("joi");
const { requireAuth, requirePermission } = require("../auth/middleware");
const { handle, validate, parseId } = require("../lib/route");
const clients = require("../tour/clients");

/**
 * Tour : clients des prestations et leurs contacts. Le bureau consulte, la commission Tour gère.
 */
const router = express.Router();
router.use(requireAuth, requirePermission("tour.read"));
const canManage = requirePermission("tour.manage");

const text = (max) => Joi.string().trim().max(max).allow("", null);
const clientFields = {
  kind: Joi.string().valid(...clients.KIND_KEYS),
  name: Joi.string().trim().min(1).max(120),
  address: text(200),
  postalCode: text(10),
  city: text(80),
  siret: Joi.string()
    .trim()
    .pattern(/^[\d ]{9,17}$/)
    .allow("", null)
    .messages({ "string.pattern.base": "SIRET : 14 chiffres" }),
  email: Joi.string().trim().email().max(160).allow("", null).messages({ "string.email": "Adresse e-mail invalide" }),
  phone: text(30),
  notes: text(2000),
  archived: Joi.boolean(),
};
const clientCreate = Joi.object({ ...clientFields, kind: clientFields.kind.required(), name: clientFields.name.required() });
const clientUpdate = Joi.object(clientFields).min(1).messages({ "object.min": "Aucune modification" });
const contactFields = {
  name: Joi.string().trim().min(1).max(120),
  role: text(120),
  email: Joi.string().trim().email().max(160).allow("", null).messages({ "string.email": "Adresse e-mail invalide" }),
  phone: text(30),
  isPrimary: Joi.boolean(),
};
const contactCreate = Joi.object({ ...contactFields, name: contactFields.name.required() });
const contactUpdate = Joi.object(contactFields).min(1).messages({ "object.min": "Aucune modification" });

// Les champs vidés sont enregistrés à null
const blanksToNull = (data) => Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v === "" ? null : v]));

const clientId = (req) => parseId(req.params.id, "Client introuvable");
const contactId = (req) => parseId(req.params.contactId, "Contact introuvable");

router.get(
  "/",
  handle(async (req, res) => {
    const { q } = validate(Joi.object({ q: Joi.string().trim().max(80).allow("") }), req.query);
    res.json({ clients: await clients.listClients({ search: q }), kinds: clients.KINDS });
  }),
);

router.get(
  "/:id",
  handle(async (req, res) => res.json(await clients.getClient(clientId(req)))),
);

router.post(
  "/",
  canManage,
  handle(async (req, res) =>
    res.status(201).json(await clients.saveClient(null, blanksToNull(validate(clientCreate, req.body)), req.member)),
  ),
);

router.patch(
  "/:id",
  canManage,
  handle(async (req, res) =>
    res.json(await clients.saveClient(clientId(req), blanksToNull(validate(clientUpdate, req.body)), req.member)),
  ),
);

router.post(
  "/:id/contacts",
  canManage,
  handle(async (req, res) =>
    res
      .status(201)
      .json(await clients.saveContact(clientId(req), null, blanksToNull(validate(contactCreate, req.body)), req.member)),
  ),
);

router.patch(
  "/:id/contacts/:contactId",
  canManage,
  handle(async (req, res) =>
    res.json(
      await clients.saveContact(clientId(req), contactId(req), blanksToNull(validate(contactUpdate, req.body)), req.member),
    ),
  ),
);

router.delete(
  "/:id/contacts/:contactId",
  canManage,
  handle(async (req, res) => res.json(await clients.deleteContact(clientId(req), contactId(req), req.member))),
);

module.exports = { router };
