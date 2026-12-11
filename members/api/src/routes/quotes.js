const express = require("express");
const Joi = require("joi");
const { requireAuth, requirePermission } = require("../auth/middleware");
const { handle, validate, parseId } = require("../lib/route");
const quotes = require("../tour/quotes");
const reminders = require("../tour/quoteReminders");
const { getClient } = require("../tour/clients");
const { getOrganization } = require("../tour/organization");
const { quotePdf } = require("../tour/documentPdf");

/**
 * Tour : devis et leurs relances. Le bureau consulte, la commission Tour gère.
 */
const router = express.Router();
router.use(requireAuth, requirePermission("tour.read"));
const canManage = requirePermission("tour.manage");

const id = Joi.number().integer().positive();
const day = Joi.string()
  .pattern(/^\d{4}-\d{2}-\d{2}$/)
  .messages({ "string.pattern.base": "Date attendue au format AAAA-MM-JJ" });
const text = (max) => Joi.string().trim().max(max).allow("", null);
const line = Joi.object({
  label: Joi.string().trim().min(1).max(200).required(),
  quantity: Joi.number().positive().precision(2).max(9999).required(),
  unitPrice: Joi.number().min(0).precision(2).max(999999).required(),
});
const fields = {
  clientId: id,
  contactId: id.allow(null),
  eventId: id.allow(null),
  title: Joi.string().trim().min(1).max(160),
  eventDay: day.allow(null),
  place: text(200),
  notes: text(2000),
  lines: Joi.array().items(line).max(50),
};
const createSchema = Joi.object({ ...fields, clientId: id.required(), title: fields.title.required() });
const updateSchema = Joi.object(fields).min(1).messages({ "object.min": "Aucune modification" });
const statusSchema = Joi.object({
  status: Joi.string()
    .valid(...quotes.STATUS_KEYS)
    .required(),
  validUntil: day,
});
const reminderSchema = Joi.object({ dueOn: day.required(), note: text(300) });
const listSchema = Joi.object({ statut: Joi.string().valid(...quotes.STATUS_KEYS), client: id });

const blanksToNull = (data) => Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v === "" ? null : v]));
const quoteId = (req) => parseId(req.params.id, "Devis introuvable");
const reminderId = (req) => parseId(req.params.reminderId, "Relance introuvable");

// Devis, statuts possibles et relances à faire
router.get(
  "/",
  handle(async (req, res) => {
    const q = validate(listSchema, req.query);
    const [list, due] = await Promise.all([
      quotes.listQuotes({ status: q.statut, clientId: q.client }),
      reminders.dueReminders(),
    ]);
    res.json({ quotes: list, statuses: quotes.STATUSES, dueReminders: due });
  }),
);

router.get(
  "/:id",
  handle(async (req, res) => res.json(await quotes.getQuote(quoteId(req)))),
);

// Le devis en PDF, à envoyer au client (un brouillon porte un filigrane)
router.get(
  "/:id/pdf",
  handle(async (req, res) => {
    const quote = await quotes.getQuote(quoteId(req));
    const [client, org] = await Promise.all([getClient(quote.client.id), getOrganization()]);
    res.type("application/pdf");
    res.set("Content-Disposition", `inline; filename="${quote.number}.pdf"`);
    quotePdf(quote, client, org).pipe(res);
  }),
);

router.post(
  "/",
  canManage,
  handle(async (req, res) =>
    res.status(201).json(await quotes.createQuote(blanksToNull(validate(createSchema, req.body)), req.member)),
  ),
);

router.patch(
  "/:id",
  canManage,
  handle(async (req, res) =>
    res.json(await quotes.updateQuote(quoteId(req), blanksToNull(validate(updateSchema, req.body)), req.member)),
  ),
);

router.delete(
  "/:id",
  canManage,
  handle(async (req, res) => {
    await quotes.deleteQuote(quoteId(req), req.member);
    res.status(204).end();
  }),
);

router.put(
  "/:id/statut",
  canManage,
  handle(async (req, res) => res.json(await quotes.setStatus(quoteId(req), validate(statusSchema, req.body), req.member))),
);

router.post(
  "/:id/relances",
  canManage,
  handle(async (req, res) => {
    await reminders.addReminder(quoteId(req), validate(reminderSchema, req.body), req.member);
    res.status(201).json(await quotes.getQuote(quoteId(req)));
  }),
);

router.put(
  "/:id/relances/:reminderId",
  canManage,
  handle(async (req, res) => {
    const { done } = validate(Joi.object({ done: Joi.boolean().required() }), req.body);
    await reminders.markReminder(quoteId(req), reminderId(req), done, req.member);
    res.json(await quotes.getQuote(quoteId(req)));
  }),
);

router.delete(
  "/:id/relances/:reminderId",
  canManage,
  handle(async (req, res) => {
    await reminders.removeReminder(quoteId(req), reminderId(req), req.member);
    res.json(await quotes.getQuote(quoteId(req)));
  }),
);

module.exports = { router };
