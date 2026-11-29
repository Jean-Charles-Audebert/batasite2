const express = require("express");
const argon2 = require("argon2");
const Joi = require("joi");
const { HttpError } = require("../../../../shared/http");
const { pool } = require("../db/pool");
const { loadMemberContext } = require("../auth/permissions");
const { REFRESH_COOKIE, verify, startSession, renewAccess, endSession } = require("../auth/session");
const { requireAuth } = require("../auth/middleware");
const { loginLimiter } = require("../lib/rateLimit");

const router = express.Router();

const loginSchema = Joi.object({
  email: Joi.string().trim().lowercase().email({ tlds: { allow: false } }).max(254).required(),
  password: Joi.string().min(1).max(200).required(),
});

// Hash factice : même temps de réponse que le compte existe ou non
let dummyHash;
const getDummyHash = async () => (dummyHash ||= await argon2.hash("mot-de-passe-factice"));

// Ce que le front reçoit du membre connecté : jamais le token_version ni l'indicateur de rôle secret
// eslint-disable-next-line no-unused-vars
const publicMember = ({ tokenVersion, isSuperAdmin, ...member }) => member;

// POST /api/auth/login
router.post("/login", loginLimiter, async (req, res, next) => {
  try {
    const { error, value } = loginSchema.validate(req.body || {});
    if (error) throw new HttpError(400, "Identifiants invalides");

    const { rows } = await pool.query(
      "SELECT id, password_hash, status FROM users WHERE lower(email) = $1",
      [value.email]
    );
    const user = rows[0];

    let ok = false;
    try {
      ok = await argon2.verify(user?.password_hash || (await getDummyHash()), value.password);
    } catch {
      ok = false;
    }
    if (!user || !ok || user.status !== "actif") throw new HttpError(401, "Identifiants invalides");

    const member = await loadMemberContext(user.id);
    startSession(res, member);
    res.json({ member: publicMember(member) });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/refresh : renouvelle le jeton d'accès
router.post("/refresh", async (req, res, next) => {
  try {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (!token) throw new HttpError(401, "Session expirée");
    let payload;
    try {
      payload = verify(token, "refresh");
    } catch {
      throw new HttpError(401, "Session expirée");
    }
    const member = await loadMemberContext(payload.sub);
    if (!member || member.tokenVersion !== payload.tv) {
      endSession(res);
      throw new HttpError(401, "Session expirée");
    }
    renewAccess(res, member);
    res.json({ member: publicMember(member) });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/logout
router.post("/logout", (req, res) => {
  endSession(res);
  res.json({ ok: true });
});

// GET /api/auth/me : membre connecté, rôles, commissions, permissions
router.get("/me", requireAuth, (req, res) => {
  res.json({ member: publicMember(req.member) });
});

module.exports = { router, publicMember };
