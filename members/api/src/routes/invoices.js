const express = require("express");
const Joi = require("joi");
const { requireAuth, requirePermission } = require("../auth/middleware");
const { handle, validate, parseId } = require("../lib/route");
const invoices = require("../tour/invoices");
const { getClient } = require("../tour/clients");
const { getOrganization } = require("../tour/organization");
const { invoicePdf, creditNotePdf } = require("../tour/documentPdf");
const { HttpError } = require("../../../../shared/http");
const payments = require("../tour/invoicePayments");

/**
 * Tour : factures établies à partir des devis acceptés. Le bureau consulte, la commission Tour émet et annule.
 */
const router = express.Router();
router.use(requireAuth, requirePermission("tour.read"));
const canManage = requirePermission("tour.manage");

const id = Joi.number().integer().positive();
const day = Joi.string()
  .pattern(/^\d{4}-\d{2}-\d{2}$/)
  .messages({ "string.pattern.base": "Date attendue au format AAAA-MM-JJ" });
const createSchema = Joi.object({ quoteId: id.required(), dueOn: day, notes: Joi.string().trim().max(2000).allow("", null) });
const cancelSchema = Joi.object({
  reason: Joi.string().trim().min(3).max(300).required().messages({ "any.required": "Indiquez le motif de l'annulation" }),
});
const paymentSchema = Joi.object({
  amount: Joi.number().positive().precision(2).max(999999).required(),
  paidOn: day.required(),
  paymentMethodId: id.required(),
  accountId: id,
  reference: Joi.string().trim().max(80).allow("", null),
});
const listSchema = Joi.object({ statut: Joi.string().valid(...invoices.STATUS_KEYS), client: id });
const invoiceId = (req) => parseId(req.params.id, "Facture introuvable");

router.get(
  "/",
  handle(async (req, res) => {
    const q = validate(listSchema, req.query);
    res.json({ invoices: await invoices.listInvoices({ status: q.statut, clientId: q.client }), statuses: invoices.STATUSES });
  }),
);

router.get(
  "/:id",
  handle(async (req, res) => res.json(await invoices.getInvoice(invoiceId(req)))),
);

// La facture en PDF (une facture annulée porte un filigrane)
router.get(
  "/:id/pdf",
  handle(async (req, res) => {
    const invoice = await invoices.getInvoice(invoiceId(req));
    const [client, org] = await Promise.all([getClient(invoice.client.id), getOrganization()]);
    res.type("application/pdf");
    res.set("Content-Disposition", `inline; filename="${invoice.number}.pdf"`);
    invoicePdf(invoice, client, org).pipe(res);
  }),
);

// L'avoir d'une facture annulée, en PDF
router.get(
  "/:id/avoir/pdf",
  handle(async (req, res) => {
    const invoice = await invoices.getInvoice(invoiceId(req));
    if (!invoice.creditNote) throw new HttpError(404, "Cette facture n'a pas d'avoir");
    const [client, org] = await Promise.all([getClient(invoice.client.id), getOrganization()]);
    res.type("application/pdf");
    res.set("Content-Disposition", `inline; filename="${invoice.creditNote.number}.pdf"`);
    creditNotePdf(invoice, client, org).pipe(res);
  }),
);

router.post(
  "/",
  canManage,
  handle(async (req, res) => {
    const { quoteId, ...data } = validate(createSchema, req.body);
    res.status(201).json(await invoices.createFromQuote(quoteId, data, req.member));
  }),
);

router.post(
  "/:id/annulation",
  canManage,
  handle(async (req, res) =>
    res.json(await invoices.cancelInvoice(invoiceId(req), validate(cancelSchema, req.body).reason, req.member)),
  ),
);

// Paiements : recettes de la trésorerie, enregistrées par la commission Trésorerie
const canCash = requirePermission("treasury.manage");

router.post(
  "/:id/paiements",
  canCash,
  handle(async (req, res) => {
    await payments.recordPayment(invoiceId(req), validate(paymentSchema, req.body), req.member);
    res.status(201).json(await invoices.getInvoice(invoiceId(req)));
  }),
);

router.delete(
  "/:id/paiements/:entryId",
  canCash,
  handle(async (req, res) => {
    await payments.removePayment(invoiceId(req), parseId(req.params.entryId, "Paiement introuvable"), req.member);
    res.json(await invoices.getInvoice(invoiceId(req)));
  }),
);

module.exports = { router };
