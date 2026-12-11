const express = require("express");
const Joi = require("joi");
const { HttpError } = require("../../../../shared/http");
const { requireAuth, requirePermission } = require("../auth/middleware");
const { handle, validate, parseId } = require("../lib/route");
const entries = require("../treasury/entries");
const attachments = require("../treasury/attachments");
const summary = require("../treasury/summary");
const { receiveDocument, prepareDocument } = require("../lib/documentUpload");
const { fiscalYearOf, isFiscalYear } = require("../treasury/fiscalYear");

/**
 * Écritures de la trésorerie (/api/tresorerie/ecritures) : le bureau consulte, la Trésorerie saisit et règle.
 */
const router = express.Router();
router.use(requireAuth, requirePermission("treasury.read"));
const canManage = requirePermission("treasury.manage");

const id = Joi.number().integer().positive();
const day = Joi.string()
  .pattern(/^\d{4}-\d{2}-\d{2}$/)
  .messages({ "string.pattern.base": "Date attendue au format AAAA-MM-JJ" });
const fields = {
  kind: Joi.string().valid("recette", "depense"),
  label: Joi.string().trim().min(1).max(160),
  amount: Joi.number().positive().precision(2).max(99999999),
  commissionId: id.allow(null),
  categoryId: id.allow(null),
  dueOn: day,
  notes: Joi.string().trim().max(2000).allow("", null),
};
const createSchema = Joi.object({
  ...fields,
  kind: fields.kind.required(),
  label: fields.label.required(),
  amount: fields.amount.required(),
  dueOn: fields.dueOn.required(),
});
const updateSchema = Joi.object(fields).min(1).messages({ "object.min": "Aucune modification" });
const settleSchema = Joi.object({
  paidOn: day.required(),
  accountId: id,
  paymentMethodId: id.required(),
  reference: Joi.string().trim().max(80).allow("", null),
});
const filterSchema = Joi.object({
  exercice: Joi.string(),
  type: fields.kind,
  commission: id,
  categorie: id,
  statut: Joi.string().valid("prevue", "reglee"),
  compte: id,
});

const entryId = (req) => parseId(req.params.id, "Écriture introuvable");
const blankNotes = (data) => ("notes" in data && !data.notes ? { ...data, notes: null } : data);

// Exercice (l'exercice en cours par défaut) et filtres de la requête
const readFilters = (req) => {
  const q = validate(filterSchema, req.query);
  const fiscalYear = q.exercice || fiscalYearOf(new Date());
  if (!isFiscalYear(fiscalYear)) throw new HttpError(400, "Exercice invalide");
  return [
    fiscalYear,
    { kind: q.type, commissionId: q.commission, categoryId: q.categorie, status: q.statut, accountId: q.compte },
  ];
};

router.get(
  "/",
  handle(async (req, res) => res.json(await entries.listEntries(...readFilters(req)))),
);

// Bilan : totaux, répartitions en %, mois par mois
router.get(
  "/bilan",
  handle(async (req, res) => res.json(await summary.getSummary(...readFilters(req)))),
);

// Export CSV des écritures filtrées (ouvert directement par le tableur)
router.get(
  "/export.csv",
  handle(async (req, res) => {
    const [fiscalYear, filters] = readFilters(req);
    res.set({
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="tresorerie-${fiscalYear}.csv"`,
      "Cache-Control": "no-store",
    });
    res.send(await summary.entriesCsv(fiscalYear, filters));
  }),
);

router.get(
  "/:id",
  handle(async (req, res) => res.json(await entries.getEntry(entryId(req)))),
);

router.post(
  "/",
  canManage,
  handle(async (req, res) =>
    res.status(201).json(await entries.createEntry(blankNotes(validate(createSchema, req.body)), req.member)),
  ),
);

router.patch(
  "/:id",
  canManage,
  handle(async (req, res) =>
    res.json(await entries.updateEntry(entryId(req), blankNotes(validate(updateSchema, req.body)), req.member)),
  ),
);

router.delete(
  "/:id",
  canManage,
  handle(async (req, res) => {
    await entries.deleteEntry(entryId(req), req.member);
    res.status(204).end();
  }),
);

// Règlement : enregistre la date et le mode (réglée), ou l'annule (redevient prévue)
router.put(
  "/:id/reglement",
  canManage,
  handle(async (req, res) => res.json(await entries.settleEntry(entryId(req), validate(settleSchema, req.body), req.member))),
);

router.delete(
  "/:id/reglement",
  canManage,
  handle(async (req, res) => res.json(await entries.settleEntry(entryId(req), null, req.member))),
);

// Justificatifs : ajout (champ « fichier »), consultation dans le navigateur, retrait
const attachmentId = (req) => parseId(req.params.fileId, "Justificatif introuvable");

router.post(
  "/:id/justificatifs",
  canManage,
  receiveDocument("fichier"),
  handle(async (req, res) => {
    const id = entryId(req);
    await attachments.addAttachment(id, await prepareDocument(req.file), req.member);
    res.status(201).json(await entries.getEntry(id));
  }),
);

router.get(
  "/:id/justificatifs/:fileId",
  handle(async (req, res) => {
    const file = await attachments.getAttachment(entryId(req), attachmentId(req));
    res.set({
      "Content-Type": file.mime,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "Cache-Control": "private, max-age=3600",
    });
    res.send(file.content);
  }),
);

router.delete(
  "/:id/justificatifs/:fileId",
  canManage,
  handle(async (req, res) => {
    const id = entryId(req);
    await attachments.removeAttachment(id, attachmentId(req), req.member);
    res.json(await entries.getEntry(id));
  }),
);

module.exports = { router };
