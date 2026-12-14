const express = require("express");
const argon2 = require("argon2");
const Joi = require("joi");
const { HttpError } = require("../../../../shared/http");
const { pool } = require("../db/pool");
const { loadMemberContext } = require("../auth/permissions");
const { REFRESH_COOKIE, verify, startSession, renewAccess, endSession } = require("../auth/session");
const { requireAuth } = require("../auth/middleware");
const { loginLimiter, forgotLimiter, tokenLimiter } = require("../lib/rateLimit");
const { hashToken } = require("../../../../shared/tokens");
const { withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");
const { recordLogin, recordFailedLogin } = require("../activity/log");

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
    if (!user || !ok || user.status !== "actif") {
      const reason = !user ? "adresse inconnue" : !ok ? "mot de passe incorrect" : "compte inactif";
      await recordFailedLogin(req, user?.id ?? null, reason);
      throw new HttpError(401, "Identifiants invalides");
    }

    const member = await loadMemberContext(user.id);
    startSession(res, member);
    await recordLogin(req, member, "mot de passe");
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

// ------------------------------------------------------------------ Activation et mot de passe oublié
// Le lien reçu par e-mail contient un jeton ; seule son empreinte est en base, valable un temps limité.
const findByToken = async (token, db = pool) => {
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) return null;
  const { rows } = await db.query(
    `SELECT id, first_name, nickname, last_name, token_purpose FROM users
      WHERE password_reset_token = $1 AND password_reset_expires > now() AND status = 'actif'`,
    [hashToken(token)]
  );
  return rows[0] || null;
};

// GET /api/auth/token?jeton=… : le lien est-il valable ? (pour accueillir le membre par son prénom)
router.get("/token", tokenLimiter, async (req, res, next) => {
  try {
    const user = await findByToken(req.query.jeton);
    if (!user) throw new HttpError(400, "Ce lien n'est plus valable : demandez-en un nouveau");
    res.json({ firstName: user.first_name, purpose: user.token_purpose });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/activate { token, password } : choisir son mot de passe, puis connexion directe
router.post("/activate", tokenLimiter, async (req, res, next) => {
  try {
    const { error, value } = Joi.object({
      token: Joi.string().required(),
      password: Joi.string().min(10).max(200).required().messages({
        "string.min": "Le mot de passe doit contenir au moins 10 caractères",
      }),
    }).validate(req.body || {});
    if (error) throw new HttpError(400, error.details[0].message);

    const userId = await withTransaction(async (db) => {
      const user = await findByToken(value.token, db);
      if (!user) throw new HttpError(400, "Ce lien n'est plus valable : demandez-en un nouveau");
      await db.query(
        `UPDATE users SET password_hash = $1, password_reset_token = NULL, password_reset_expires = NULL,
                token_purpose = NULL, token_version = token_version + 1, updated_at = now()
          WHERE id = $2`,
        [await argon2.hash(value.password), user.id]
      );
      await audit(db, { actorId: user.id, action: `account.${user.token_purpose || "password"}`, targetType: "member", targetId: user.id });
      return user.id;
    });
    const member = await loadMemberContext(userId);
    startSession(res, member);
    await recordLogin(req, member, "lien d'activation");
    res.json({ member: publicMember(member) });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/forgot { email } : réponse identique que le compte existe ou non
router.post("/forgot", forgotLimiter, async (req, res, next) => {
  try {
    const { error, value } = Joi.object({
      email: Joi.string().trim().lowercase().email({ tlds: { allow: false } }).max(254).required(),
    }).validate(req.body || {});
    if (error) throw new HttpError(400, "Adresse e-mail invalide");
    const { rows } = await pool.query(
      "SELECT id, first_name, email, password_hash FROM users WHERE lower(email) = $1 AND status = 'actif'",
      [value.email]
    );
    if (rows.length) {
      const { sendAccountLink } = require("../admin/members");
      const { flushOutboxLater } = require("../notifications/service");
      await withTransaction((db) =>
        sendAccountLink(db, rows[0], rows[0].password_hash ? "reinitialisation" : "invitation", null)
      );
      flushOutboxLater();
    }
    res.json({ ok: true, message: "Si un compte existe pour cette adresse, un e-mail vient d'être envoyé." });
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
