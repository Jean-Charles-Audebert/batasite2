/**
 * Accès de démonstration (prototype uniquement) : se connecter en tant que l'un des profils fictifs,
 * avec un code partagé. Ces routes n'existent pas si DEMO_MODE n'est pas activé.
 */
const express = require("express");
const Joi = require("joi");
const { HttpError } = require("../../../../shared/http");
const { safeEqual } = require("../../../../shared/tokens");
const { config } = require("../config");
const { pool } = require("../db/pool");
const { PERSONAS } = require("../demo/personas");
const { loadMemberContext } = require("../auth/permissions");
const { startSession } = require("../auth/session");
const { demoLimiter } = require("../lib/rateLimit");
const { publicMember } = require("./auth");
const { recordLogin } = require("../activity/log");

const router = express.Router();

const loginSchema = Joi.object({
  code: Joi.string().max(100).allow("").default(""),
  persona: Joi.string()
    .valid(...PERSONAS.map((p) => p.key))
    .required(),
});

// GET /api/demo/personas : liste des profils (sans données personnelles)
router.get("/personas", (req, res) => {
  res.json({ personas: PERSONAS });
});

// POST /api/demo/login
router.post("/login", demoLimiter, async (req, res, next) => {
  try {
    const { error, value } = loginSchema.validate(req.body || {});
    if (error) throw new HttpError(400, "Demande invalide");
    if (!config.demo.public && !safeEqual(value.code, config.demo.code)) {
      throw new HttpError(401, "Code de démonstration incorrect");
    }

    const { rows } = await pool.query("SELECT id FROM users WHERE demo_persona = $1 AND status = 'actif'", [
      value.persona,
    ]);
    if (!rows.length) throw new HttpError(503, "Données de démonstration absentes : lancez npm run seed:demo");

    const member = await loadMemberContext(rows[0].id);
    startSession(res, member);
    await recordLogin(req, member, "démo");
    res.json({ member: publicMember(member) });
  } catch (err) {
    next(err);
  }
});

module.exports = { router };
