/**
 * Ce que l'appli signale au journal d'activité : pages vues (le parcours) et erreurs du navigateur.
 * Le parcours du super admin n'est pas noté : ses visites trahiraient un rôle qui doit rester invisible.
 */
const express = require("express");
const Joi = require("joi");
const { requireAuth } = require("../auth/middleware");
const { handle, validate } = require("../lib/route");
const { record } = require("../activity/log");

const router = express.Router();
router.use(requireAuth);

const path = Joi.string().trim().pattern(/^\//).max(300).required();

// POST /api/activite/page { path }
router.post(
  "/page",
  handle(async (req, res) => {
    const value = validate(Joi.object({ path }), req.body);
    if (!req.member.isSuperAdmin) await record("page", { userId: req.member.id, path: value.path });
    res.status(204).end();
  }),
);

// POST /api/activite/erreur { path, message, stack? }
router.post(
  "/erreur",
  handle(async (req, res) => {
    const value = validate(
      Joi.object({ path, message: Joi.string().max(500).required(), stack: Joi.string().max(2000).allow("") }),
      req.body,
    );
    await record("erreur", {
      userId: req.member.id,
      path: value.path,
      detail: { source: "web", message: value.message, stack: value.stack || undefined },
    });
    res.status(204).end();
  }),
);

module.exports = { router };
