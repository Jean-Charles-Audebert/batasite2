const express = require("express");
const Joi = require("joi");
const { HttpError } = require("../../../../shared/http");
const { requireAuth, requirePermission } = require("../auth/middleware");
const { handle, validate, parseId } = require("../lib/route");
const { imageUpload } = require("../lib/imageUpload");
const collections = require("../costumes/collections");
const assignments = require("../costumes/assignments");
const loans = require("../costumes/loans");

/**
 * Costumes : collections, pièces et stock. Consultables par tous les membres, gérés par la commission Costume.
 */
const router = express.Router();
router.use(requireAuth);
const canManage = requirePermission("costumes.manage");

const collectionId = (req) => parseId(req.params.id, "Collection introuvable");
const pieceId = (req) => parseId(req.params.pieceId, "Pièce introuvable");

// Texte facultatif : une chaîne vide efface la valeur
const text = (max) => Joi.string().trim().max(max).allow("", null);
const blankToNull = (data) => Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v === "" ? null : v]));
const read = (schema, body) => blankToNull(validate(schema, body));
const collectionFields = { name: Joi.string().trim().min(1).max(80), description: text(1000), retired: Joi.boolean() };
const collectionCreate = Joi.object({ ...collectionFields, name: collectionFields.name.required() });
const collectionUpdate = Joi.object(collectionFields).min(1).messages({ "object.min": "Aucune modification" });

const pieceFields = {
  name: Joi.string().trim().min(1).max(60),
  part: Joi.string().valid(...collections.PART_KEYS),
  variant: text(40),
};
const pieceCreate = Joi.object({ ...pieceFields, name: pieceFields.name.required(), part: pieceFields.part.required() });
const pieceUpdate = Joi.object(pieceFields).min(1).messages({ "object.min": "Aucune modification" });
const stockSchema = Joi.object({
  sizes: Joi.array()
    .items(
      Joi.object({
        size: Joi.string().trim().min(1).max(20).required(),
        quantity: Joi.number().integer().min(0).max(999).required(),
      }),
    )
    .max(40)
    .required(),
});

router.get(
  "/",
  handle(async (req, res) => res.json({ parts: collections.PARTS, collections: await collections.listCollections() })),
);

// Suivi de la commission : stock restant de chaque collection en service, qui a quoi, qui n'a rien cette saison
router.get(
  "/suivi",
  canManage,
  handle(async (req, res) => {
    const inService = (await collections.listCollections()).filter((c) => !c.retired);
    res.json({
      collections: await Promise.all(inService.map((c) => collections.getCollection(c.id))),
      assignments: await assignments.listActive(),
      without: await assignments.membersWithout(),
    });
  }),
);

// Costumes portés et prêts en cours d'un membre (sa fiche)
router.get(
  "/membres/:userId",
  handle(async (req, res) => {
    const userId = parseId(req.params.userId, "Membre introuvable");
    res.json({ assignments: await assignments.listActive({ userId }), loans: await loans.listLoans({ userId }) });
  }),
);

router.get(
  "/:id",
  handle(async (req, res) =>
    res.json({ parts: collections.PARTS, collection: await collections.getCollection(collectionId(req)) }),
  ),
);

router.post(
  "/",
  canManage,
  handle(async (req, res) => {
    res.status(201).json({ collection: await collections.createCollection(read(collectionCreate, req.body), req.member) });
  }),
);

router.patch(
  "/:id",
  canManage,
  handle(async (req, res) => {
    res.json({ collection: await collections.updateCollection(collectionId(req), read(collectionUpdate, req.body), req.member) });
  }),
);

router.delete(
  "/:id",
  canManage,
  handle(async (req, res) => {
    await collections.deleteCollection(collectionId(req), req.member);
    res.status(204).end();
  }),
);

// PUT /api/costumes/:id/photo (champ « photo »)
router.put(
  "/:id/photo",
  canManage,
  imageUpload.single("photo"),
  handle(async (req, res) => {
    if (!req.file) throw new HttpError(400, "Aucune image reçue");
    res.json({ collection: await collections.setPhoto(collectionId(req), req.file.buffer, req.member) });
  }),
);

router.delete(
  "/:id/photo",
  canManage,
  handle(async (req, res) => res.json({ collection: await collections.setPhoto(collectionId(req), null, req.member) })),
);

router.post(
  "/:id/pieces",
  canManage,
  handle(async (req, res) => {
    res.status(201).json({ collection: await collections.addPiece(collectionId(req), read(pieceCreate, req.body), req.member) });
  }),
);

router.patch(
  "/pieces/:pieceId",
  canManage,
  handle(async (req, res) => {
    res.json({ collection: await collections.updatePiece(pieceId(req), read(pieceUpdate, req.body), req.member) });
  }),
);

router.delete(
  "/pieces/:pieceId",
  canManage,
  handle(async (req, res) => res.json({ collection: await collections.deletePiece(pieceId(req), req.member) })),
);

router.put(
  "/pieces/:pieceId/stock",
  canManage,
  handle(async (req, res) => {
    const { sizes } = validate(stockSchema, req.body);
    res.json({ collection: await collections.setStock(pieceId(req), sizes, req.member) });
  }),
);

// ------------------------------------------------------------------ Attributions de la saison
const assignSchema = Joi.object({
  userId: Joi.number().integer().positive().required(),
  items: Joi.array()
    .items(
      Joi.object({ pieceId: Joi.number().integer().positive().required(), size: Joi.string().trim().min(1).max(20).required() }),
    )
    .min(1)
    .max(20)
    .unique("pieceId")
    .required()
    .messages({ "array.min": "Choisissez au moins une pièce", "array.unique": "Une même pièce est choisie deux fois" }),
});
const suggestionSchema = Joi.object({
  userId: Joi.number().integer().positive().required(),
  variant: Joi.string().trim().max(40).allow(""),
});

// Qui porte quoi dans cette collection (attributions pas encore rendues)
router.get(
  "/:id/attributions",
  handle(async (req, res) => res.json({ assignments: await assignments.listActive({ collectionId: collectionId(req) }) })),
);

// Tailles proposées pour habiller un membre (d'après son profil et le stock disponible)
router.get(
  "/:id/suggestion",
  canManage,
  handle(async (req, res) => {
    const { userId, variant } = validate(suggestionSchema, req.query);
    res.json(await assignments.suggest(collectionId(req), userId, variant || null));
  }),
);

router.post(
  "/:id/attributions",
  canManage,
  handle(async (req, res) => {
    const { userId, items } = validate(assignSchema, req.body);
    const created = await assignments.assign(collectionId(req), userId, items, req.member);
    res.status(201).json({ created, collection: await collections.getCollection(collectionId(req)) });
  }),
);

router.post(
  "/attributions/:assignmentId/retour",
  canManage,
  handle(async (req, res) => {
    await assignments.giveBack(parseId(req.params.assignmentId, "Attribution introuvable"), req.member);
    res.json({ ok: true });
  }),
);

module.exports = { router };
