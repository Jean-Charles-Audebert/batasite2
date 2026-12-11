const express = require("express");
const Joi = require("joi");
const { HttpError } = require("../../../../shared/http");
const { requireAuth, requirePermission } = require("../auth/middleware");
const { handle, validate, parseId } = require("../lib/route");
const loans = require("../costumes/loans");

/**
 * Prêts ponctuels de costumes : consultables par tous les membres, enregistrés par la commission Costume.
 */
const router = express.Router();
router.use(requireAuth);
const canManage = requirePermission("costumes.manage");

const day = Joi.string()
  .pattern(/^\d{4}-\d{2}-\d{2}$/)
  .messages({ "string.pattern.base": "Date invalide" });
const loanSchema = Joi.object({
  userId: Joi.number().integer().positive().allow(null),
  borrowerName: Joi.string().trim().max(120).allow("", null),
  eventId: Joi.number().integer().positive().allow(null),
  reason: Joi.string().trim().min(1).max(300).required().messages({ "any.required": "Indiquez le motif du prêt" }),
  dueOn: day.required().messages({ "any.required": "Indiquez la date de retour prévue" }),
  items: Joi.array()
    .items(
      Joi.object({
        pieceId: Joi.number().integer().positive().required(),
        size: Joi.string().trim().min(1).max(20).required(),
        quantity: Joi.number().integer().min(1).max(200).required(),
      }),
    )
    .min(1)
    .max(30)
    .required()
    .messages({ "array.min": "Ajoutez au moins une pièce" }),
});

router.get(
  "/",
  handle(async (req, res) => res.json({ loans: await loans.listLoans({ all: req.query.tous === "1" }) })),
);

router.post(
  "/",
  canManage,
  handle(async (req, res) => {
    const data = validate(loanSchema, req.body);
    if (!data.userId && !data.borrowerName) throw new HttpError(400, "Indiquez à qui le costume est prêté");
    res.status(201).json({ loan: await loans.createLoan(data, req.member) });
  }),
);

router.post(
  "/:id/retour",
  canManage,
  handle(async (req, res) => res.json({ loan: await loans.returnLoan(parseId(req.params.id, "Prêt introuvable"), req.member) })),
);

module.exports = { router };
