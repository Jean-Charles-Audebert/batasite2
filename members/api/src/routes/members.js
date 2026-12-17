const express = require("express");
const path = require("path");
const Joi = require("joi");
const { HttpError } = require("../../../../shared/http");
const { config } = require("../config");
const { pool } = require("../db/pool");
const { requireAuth } = require("../auth/middleware");
const { listTrombinoscope, getProfile } = require("../members/profiles");
const { imageUpload } = require("../lib/imageUpload");
const { noPublicUpload } = require("../lib/publicDemo");
const { AVATAR_DIR, isAvatarFile, saveAvatar, removeAvatar } = require("../lib/avatars");
const { PUPITRES } = require("../lib/pupitres");
const { EMAIL_PREFERENCES } = require("../notifications/service");

const router = express.Router();
router.use(requireAuth);

const SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"];
const today = () => new Date().toISOString().slice(0, 10);
const emptyToNull = (v) => (v === "" ? null : v);

// ------------------------------------------------------------------ Trombinoscope
// GET /api/members : membres actifs + liste des pupitres (ordre d'affichage)
router.get("/", async (req, res, next) => {
  try {
    res.json({ pupitres: PUPITRES, members: await listTrombinoscope(req.member) });
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------------ Mon profil
const profileSchema = Joi.object({
  nickname: Joi.string().trim().max(40).allow("", null),
  address: Joi.string().trim().max(200).allow("", null),
  phone: Joi.string()
    .trim()
    .max(30)
    .pattern(/^[0-9+().\s-]*$/)
    .allow("", null)
    .messages({ "string.pattern.base": "Numéro de téléphone invalide" }),
  contactEmail: Joi.string().trim().email({ tlds: { allow: false } }).max(254).allow("", null),
  costumeTopSize: Joi.string().valid(...SIZES).allow("", null),
  costumeBottomSize: Joi.string().valid(...SIZES).allow("", null),
  costumeCut: Joi.string().valid("femme", "homme").allow("", null),
  birthDate: Joi.date().iso().min("1920-01-01").max(today()).allow(null),
  joinedYear: Joi.number().integer().min(1990).max(new Date().getFullYear()).allow(null),
  addressPublic: Joi.boolean(),
  phonePublic: Joi.boolean(),
  contactEmailPublic: Joi.boolean(),
  costumeTopPublic: Joi.boolean(),
  costumeBottomPublic: Joi.boolean(),
  birthYearPublic: Joi.boolean(),
  notifyEmail: Joi.string().valid(...EMAIL_PREFERENCES),
})
  .min(1)
  .messages({ "object.min": "Aucune modification" });

// Correspondance champ de l'API -> colonne en base (liste blanche)
const COLUMNS = {
  nickname: "nickname",
  address: "address",
  phone: "phone",
  contactEmail: "contact_email",
  costumeTopSize: "costume_top_size",
  costumeBottomSize: "costume_bottom_size",
  costumeCut: "costume_cut",
  birthDate: "birth_date",
  joinedYear: "joined_year",
  addressPublic: "address_public",
  phonePublic: "phone_public",
  contactEmailPublic: "contact_email_public",
  costumeTopPublic: "costume_top_public",
  costumeBottomPublic: "costume_bottom_public",
  birthYearPublic: "birth_year_public",
  notifyEmail: "notify_email",
};

// PATCH /api/members/me
router.patch("/me", async (req, res, next) => {
  try {
    const { error, value } = profileSchema.validate(req.body || {}, { stripUnknown: true });
    if (error) throw new HttpError(400, error.details[0].message);

    const sets = [];
    const params = [];
    for (const [key, raw] of Object.entries(value)) {
      const v = raw instanceof Date ? raw.toISOString().slice(0, 10) : emptyToNull(raw);
      params.push(v);
      sets.push(`${COLUMNS[key]} = $${params.length}`);
    }
    params.push(req.member.id);
    await pool.query(
      `UPDATE users SET ${sets.join(", ")}, updated_at = now() WHERE id = $${params.length}`,
      params
    );
    res.json({ profile: await getProfile(req.member.id, req.member) });
  } catch (err) {
    next(err);
  }
});

// POST /api/members/me/onboarding : écran « qui voit quoi » vu
router.post("/me/onboarding", async (req, res, next) => {
  try {
    await pool.query("UPDATE users SET onboarding_done = true WHERE id = $1", [req.member.id]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------------ Avatar
// PUT /api/members/me/avatar (champ « avatar »)
router.put("/me/avatar", noPublicUpload, imageUpload.single("avatar"), async (req, res, next) => {
  try {
    if (!req.file) throw new HttpError(400, "Aucune image reçue");
    let file;
    try {
      file = await saveAvatar(req.file.buffer);
    } catch {
      throw new HttpError(400, "Image illisible");
    }
    const { rows } = await pool.query(
      "UPDATE users SET avatar_path = $1, updated_at = now() WHERE id = $2 RETURNING (SELECT avatar_path FROM users WHERE id = $2) AS old",
      [file, req.member.id]
    );
    await removeAvatar(rows[0]?.old);
    res.json({ profile: await getProfile(req.member.id, req.member) });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/members/me/avatar : retour aux initiales
router.delete("/me/avatar", async (req, res, next) => {
  try {
    const { rows } = await pool.query("SELECT avatar_path FROM users WHERE id = $1", [req.member.id]);
    await pool.query("UPDATE users SET avatar_path = NULL, updated_at = now() WHERE id = $1", [req.member.id]);
    await removeAvatar(rows[0]?.avatar_path);
    res.json({ profile: await getProfile(req.member.id, req.member) });
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------------ Fiche d'un membre
// Un membre sans responsabilité : ce que voit « tout le monde »
const ORDINARY_MEMBER = { id: 0, permissions: [], isSuperAdmin: false };

// GET /api/members/:id ; ?apercu=1 sur sa propre fiche : la fiche telle que la voit un membre sans responsabilité
router.get("/:id", async (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || String(id) !== req.params.id) throw new HttpError(404, "Membre introuvable");
    const preview = req.query.apercu === "1" && id === req.member.id;
    const profile = await getProfile(id, preview ? ORDINARY_MEMBER : req.member);
    if (!profile) throw new HttpError(404, "Membre introuvable");
    res.json({ profile: preview ? { ...profile, preview } : profile });
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------------ Fichiers d'avatar (membres connectés uniquement)
const avatarsRouter = express.Router();
avatarsRouter.get("/:file", requireAuth, (req, res, next) => {
  if (!isAvatarFile(req.params.file)) return next(new HttpError(404, "Image introuvable"));
  res.set("Cache-Control", "private, max-age=86400");
  res.sendFile(path.join(AVATAR_DIR, req.params.file), (err) => {
    if (err && !res.headersSent) next(new HttpError(404, "Image introuvable"));
  });
});

module.exports = { router, avatarsRouter };
