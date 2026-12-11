const express = require("express");
const Joi = require("joi");
const { requireAuth, requirePermission } = require("../auth/middleware");
const { hasPermission } = require("../auth/permissions");
const { handle, validate, parseId } = require("../lib/route");
const { receiveDocument, prepareDocument } = require("../lib/documentUpload");
const claims = require("../treasury/claims");
const attachments = require("../treasury/attachments");
const decisions = require("../treasury/claimDecisions");
const { HttpError } = require("../../../../shared/http");
const { pool } = require("../db/pool");
const { displayName } = require("../auth/permissions");

/**
 * Défraiements des prestations : chaque membre présent demande les siens ; la trésorerie (et le bureau) les voit tous.
 */
const router = express.Router();
router.use(requireAuth);

const readsAll = (req) => hasPermission(req.member, "treasury.read");
const id = Joi.number().integer().positive();
const claimSchema = Joi.object({
  kind: Joi.string().valid("trajet", "frais").required(),
  label: Joi.string()
    .trim()
    .max(120)
    .when("kind", { is: "frais", then: Joi.required(), otherwise: Joi.allow("") }),
  vehicleTypeId: id.when("kind", { is: "trajet", then: Joi.required(), otherwise: Joi.forbidden() }),
  passengers: Joi.number().integer().min(1).max(9).when("kind", { is: "trajet", otherwise: Joi.forbidden() }),
  amount: Joi.number()
    .positive()
    .precision(2)
    .max(10000)
    .when("kind", { is: "frais", then: Joi.required(), otherwise: Joi.forbidden() }),
  notes: Joi.string().trim().max(500).allow(""),
});
const createSchema = claimSchema.keys({ eventId: id.required() });
const km = Joi.number().positive().precision(1).max(5000);
// Demande établie par la trésorerie pour un membre : prestation facultative, km du trajet saisis ici
const createForSchema = claimSchema.keys({
  userId: id.required(),
  eventId: id.allow(null),
  distanceKm: km.when("kind", { is: "trajet", otherwise: Joi.forbidden() }),
});
// mien : seulement ses propres demandes (« Mes défraiements », même pour la trésorerie)
const listSchema = Joi.object({
  evenement: id,
  statut: Joi.string().valid(...claims.STATUSES.map((s) => s.key)),
  mien: Joi.boolean(),
});

const claimId = (req) => parseId(req.params.id, "Demande introuvable");

// Demandes visibles (les siennes, ou toutes pour la trésorerie), avec le barème des véhicules pour le formulaire
router.get(
  "/",
  handle(async (req, res) => {
    const q = validate(listSchema, req.query);
    const [list, vehicleTypes] = await Promise.all([
      claims.listClaims({ eventId: q.evenement, status: q.statut, userId: readsAll(req) && !q.mien ? null : req.member.id }),
      claims.listVehicleTypes(),
    ]);
    res.json({ claims: list, vehicleTypes, statuses: claims.STATUSES });
  }),
);

// Un membre demande pour lui ; la trésorerie peut établir une demande pour un membre (userId)
router.post(
  "/",
  handle(async (req, res) => {
    if (req.body?.userId === undefined) {
      return res.status(201).json(await claims.createClaim(validate(createSchema, req.body), req.member));
    }
    if (!hasPermission(req.member, "treasury.manage")) throw new HttpError(403, "Réservé à la trésorerie");
    res.status(201).json(await claims.createClaimFor(validate(createForSchema, req.body), req.member));
  }),
);

router.put(
  "/:id",
  handle(async (req, res) => res.json(await claims.updateClaim(claimId(req), validate(claimSchema, req.body), req.member))),
);

router.delete(
  "/:id",
  handle(async (req, res) => {
    await claims.deleteClaim(claimId(req), req.member);
    res.status(204).end();
  }),
);

// Justificatifs : joints et retirés par l'auteur tant que la demande n'est pas traitée
router.post(
  "/:id/justificatifs",
  receiveDocument("fichier"),
  handle(async (req, res) => {
    const id = claimId(req);
    await claims.ownPending(id, req.member);
    await attachments.addAttachment(id, await prepareDocument(req.file), req.member, "claim");
    res.status(201).json(await claims.getClaim(id));
  }),
);

router.get(
  "/:id/justificatifs/:fileId",
  handle(async (req, res) => {
    const id = claimId(req);
    claims.assertCanSee(await claims.getClaim(id), req.member, readsAll(req));
    attachments.sendAttachment(
      res,
      await attachments.getAttachment(id, parseId(req.params.fileId, "Justificatif introuvable"), "claim"),
    );
  }),
);

router.delete(
  "/:id/justificatifs/:fileId",
  handle(async (req, res) => {
    const id = claimId(req);
    await claims.ownPending(id, req.member);
    await attachments.removeAttachment(id, parseId(req.params.fileId, "Justificatif introuvable"), req.member, "claim");
    res.json(await claims.getClaim(id));
  }),
);

// Décisions de la trésorerie : valider (crée la dépense), refuser (avec un motif), rouvrir
const canDecide = requirePermission("treasury.manage");
const validateSchema = Joi.object({ dueOn: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/) });
const refuseSchema = Joi.object({ note: Joi.string().trim().min(1).max(500).required() });

// Membres actifs, pour établir une demande à leur nom
router.get(
  "/membres",
  canDecide,
  handle(async (req, res) => {
    const { rows } = await pool.query(
      "SELECT id, first_name, last_name, nickname FROM users WHERE status = 'actif' ORDER BY coalesce(nickname, first_name), last_name",
    );
    res.json({ members: rows.map((u) => ({ id: u.id, name: displayName(u) })) });
  }),
);

// Km d'un trajet en attente, fixés (ou corrigés) par la trésorerie
router.put(
  "/:id/km",
  canDecide,
  handle(async (req, res) => {
    const { distanceKm } = validate(Joi.object({ distanceKm: km.required() }), req.body);
    res.json(await claims.setClaimKm(claimId(req), distanceKm, req.member));
  }),
);

router.post(
  "/:id/validation",
  canDecide,
  handle(async (req, res) =>
    res.json(await decisions.validateClaim(claimId(req), validate(validateSchema, req.body), req.member)),
  ),
);

router.post(
  "/:id/refus",
  canDecide,
  handle(async (req, res) => res.json(await decisions.refuseClaim(claimId(req), validate(refuseSchema, req.body), req.member))),
);

router.delete(
  "/:id/decision",
  canDecide,
  handle(async (req, res) => res.json(await decisions.reopenClaim(claimId(req), req.member))),
);

module.exports = { router };
