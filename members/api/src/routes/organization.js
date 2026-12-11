const express = require("express");
const Joi = require("joi");
const { requireAuth, requirePermission } = require("../auth/middleware");
const { handle, validate } = require("../lib/route");
const { getOrganization, saveOrganization } = require("../tour/organization");

/**
 * Coordonnées de l'association imprimées sur les devis et les factures : le bureau les voit, la Com' Tour les tient à jour.
 */
const router = express.Router();
router.use(requireAuth, requirePermission("tour.read"));

const text = (max) => Joi.string().trim().max(max).allow("", null);
const schema = Joi.object({
  name: Joi.string().trim().min(1).max(120),
  address: text(200),
  postalCode: text(10),
  city: text(80),
  email: Joi.string().trim().email().max(160).allow("", null).messages({ "string.email": "Adresse e-mail invalide" }),
  phone: text(30),
  website: text(160),
  siret: Joi.string()
    .trim()
    .pattern(/^[\d ]{9,17}$/)
    .allow("", null)
    .messages({ "string.pattern.base": "SIRET : 14 chiffres" }),
  rna: text(20),
  legalNotes: text(500),
  quoteTerms: text(1000),
  invoiceTerms: text(1000),
  paymentDays: Joi.number().integer().min(0).max(120),
})
  .min(1)
  .messages({ "object.min": "Aucune modification" });
const blanksToNull = (data) => Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v === "" ? null : v]));

router.get(
  "/",
  handle(async (req, res) => res.json(await getOrganization())),
);

router.patch(
  "/",
  requirePermission("tour.manage"),
  handle(async (req, res) => res.json(await saveOrganization(blanksToNull(validate(schema, req.body)), req.member))),
);

module.exports = { router };
