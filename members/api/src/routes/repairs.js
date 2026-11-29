const express = require("express");
const Joi = require("joi");
const { HttpError } = require("../../../../shared/http");
const { pool } = require("../db/pool");
const { requireAuth, requirePermission } = require("../auth/middleware");
const { hasPermission } = require("../auth/permissions");
const { ANSWERS, TYPES, questionsFor } = require("../repairs/checklists");
const { PUPITRE_KEYS } = require("../lib/pupitres");
const service = require("../repairs/service");

const router = express.Router();
router.use(requireAuth);

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    next(err);
  }
};

const parseId = (value) => {
  const id = Number.parseInt(value, 10);
  if (!Number.isInteger(id) || String(id) !== value) throw new HttpError(404, "Réparation introuvable");
  return id;
};

const validate = (schema, body) => {
  const { error, value } = schema.validate(body || {}, { stripUnknown: true });
  if (error) throw new HttpError(400, error.details[0].message);
  return value;
};

// GET /api/repairs/meta : types de problème et questionnaires par pupitre (pour l'assistant)
router.get("/meta", (req, res) => {
  res.json({
    types: TYPES,
    answers: Object.entries(ANSWERS).map(([key, label]) => ({ key, label })),
    questions: Object.fromEntries(PUPITRE_KEYS.map((p) => [p, questionsFor("lumieres", p)])),
  });
});

// POST /api/repairs : signaler un problème (sur son instrument ; Com' Instru : sur tout instrument)
const reportSchema = Joi.object({
  instrumentId: Joi.number().integer().positive().required(),
  type: Joi.string()
    .valid(...TYPES.map((t) => t.key))
    .required(),
  checklist: Joi.object().pattern(Joi.string(), Joi.string()).default({}),
  description: Joi.string().trim().max(1000).allow("", null).empty("").default(null),
});
router.post(
  "/",
  handle(async (req, res) => {
    const data = validate(reportSchema, req.body);
    res.status(201).json({ repair: await service.reportProblem(data.instrumentId, data, req.member) });
  })
);

// GET /api/repairs/mine : mes signalements (suivi par le membre qui a signalé)
router.get(
  "/mine",
  handle(async (req, res) => {
    const { rows } = await pool.query(
      "SELECT id FROM repair_requests WHERE reported_by = $1 ORDER BY created_at DESC LIMIT 50",
      [req.member.id]
    );
    res.json({ repairs: await Promise.all(rows.map((r) => service.getRepair(r.id))) });
  })
);

// GET /api/repairs?view=a_prendre|miennes|en_cours|resolues (consultation des instruments requise)
router.get(
  "/",
  requirePermission("instruments.read"),
  handle(async (req, res) => {
    const view = String(req.query.view || "en_cours");
    const instrumentId = req.query.instrument ? Number(req.query.instrument) : null;
    res.json({
      repairs: await service.listRepairs({ view: instrumentId ? "instrument" : view, viewer: req.member, instrumentId }),
      counts: await service.countOpen(req.member),
    });
  })
);

// GET /api/repairs/team : membres de la Com' Instru (pour « Affecter à… »)
router.get(
  "/team",
  requirePermission("instruments.manage"),
  handle(async (req, res) => {
    res.json({ team: await service.listTeam() });
  })
);

// GET /api/repairs/:id : responsables, ou auteur du signalement
router.get(
  "/:id",
  handle(async (req, res) => {
    const repair = await service.getRepair(parseId(req.params.id));
    if (!hasPermission(req.member, "instruments.read") && repair.reporter.id !== req.member.id) {
      throw new HttpError(403, "Accès non autorisé");
    }
    res.json({ repair });
  })
);

// POST /api/repairs/:id/assign { userId } : à soi-même par défaut
router.post(
  "/:id/assign",
  requirePermission("instruments.manage"),
  handle(async (req, res) => {
    const { userId } = validate(Joi.object({ userId: Joi.number().integer().positive() }), req.body);
    res.json({ repair: await service.assignRepair(parseId(req.params.id), userId || req.member.id, req.member) });
  })
);

// POST /api/repairs/:id/resolve { note }
router.post(
  "/:id/resolve",
  requirePermission("instruments.manage"),
  handle(async (req, res) => {
    const { note } = validate(
      Joi.object({ note: Joi.string().trim().max(1000).allow("", null).empty("").default(null) }),
      req.body
    );
    res.json({ repair: await service.resolveRepair(parseId(req.params.id), note, req.member) });
  })
);

module.exports = { router };
