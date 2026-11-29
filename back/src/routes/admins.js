const express = require("express");
const argon2 = require("argon2");
const crypto = require("crypto");
const { pool } = require("../config/db");
const { frontendUrl } = require("../config/app");
const { verifyToken, checkAdmin, checkSuperAdmin } = require("../middlewares/auth");
const { passwordResetRequestLimiter, passwordTokenLimiter } = require("../middlewares/rateLimit");
const { transporter } = require("../utils/mail");
const router = express.Router();

const EMAIL_REGEX = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
const PASSWORD_MIN = 8; // identique à la validation du login
const PASSWORD_MAX = 128;
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24h

const isValidEmail = (email) => typeof email === "string" && email.length <= 254 && EMAIL_REGEX.test(email);

const passwordError = (password) => {
  if (typeof password !== "string" || password.length < PASSWORD_MIN) {
    return `Le mot de passe doit contenir au moins ${PASSWORD_MIN} caractères`;
  }
  if (password.length > PASSWORD_MAX) {
    return `Le mot de passe ne doit pas dépasser ${PASSWORD_MAX} caractères`;
  }
  return null;
};

const parseId = (value) => {
  const id = Number.parseInt(value, 10);
  return Number.isInteger(id) && id > 0 && String(id) === String(value) ? id : null;
};

// Le token envoyé par e-mail n'est jamais stocké en clair : seule son empreinte est en base
const hashToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");

const createResetToken = () => {
  const token = crypto.randomBytes(32).toString("hex");
  return { token, tokenHash: hashToken(token), expires: new Date(Date.now() + TOKEN_TTL_MS) };
};

// Compte invité qui n'a pas encore défini son mot de passe
const INVITE_PLACEHOLDER = "temp";

// DELETE /api/admins/:id - Supprimer un admin (superadmin uniquement)
router.delete("/:id", verifyToken, checkSuperAdmin, async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: "Identifiant invalide" });

    // Ne pas permettre de supprimer un superadmin
    const { rows } = await pool.query("SELECT role FROM admins WHERE id = $1", [id]);
    if (!rows.length) {
      return res.status(404).json({ error: "Admin non trouvé" });
    }
    if (rows[0].role === "superadmin") {
      return res.status(403).json({ error: "Impossible de supprimer un superadmin" });
    }
    await pool.query("DELETE FROM admins WHERE id = $1", [id]);
    res.json({ success: true, message: "Admin supprimé" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur serveur" });
  }
});

// POST /api/admins/request-password-reset - Demande de renouvellement mot de passe
router.post("/request-password-reset", passwordResetRequestLimiter, async (req, res) => {
  const genericResponse = { success: true, message: "Si l'utilisateur existe, un email a été envoyé." };
  try {
    const { email } = req.body || {};
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: "Email invalide" });
    }

    // Uniquement les comptes actifs, ou les invitations pas encore finalisées :
    // un compte désactivé ne doit pas pouvoir se réactiver via ce lien
    const { rows: admins } = await pool.query(
      "SELECT id, email FROM admins WHERE email = $1 AND (is_active = true OR password_hash = $2)",
      [email, INVITE_PLACEHOLDER]
    );
    if (!admins.length) {
      // Ne pas révéler si l'utilisateur existe ou non
      return res.status(200).json(genericResponse);
    }

    const { token, tokenHash, expires } = createResetToken();
    await pool.query(
      "UPDATE admins SET password_reset_token = $1, password_reset_expires = $2 WHERE id = $3",
      [tokenHash, expires, admins[0].id]
    );

    const resetLink = `${frontendUrl}/set-password?token=${token}`;
    await transporter.sendMail({
      from: process.env.SMTP_FROM_NOREPLY,
      to: admins[0].email,
      subject: "Renouvellement de mot de passe - Batala La Rochelle Admin",
      html: `
        <h2>Renouvellement de mot de passe</h2>
        <p>Vous avez demandé à renouveler votre mot de passe.</p>
        <p><a href="${resetLink}">Cliquez ici pour définir un nouveau mot de passe</a></p>
        <p>Ce lien expire dans 24 heures. Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.</p>
      `,
    });

    res.status(200).json(genericResponse);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur serveur" });
  }
});

// GET /api/admins - Lister les admins (sauf superadmin)
router.get("/", verifyToken, checkAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT id, email, role, is_active, created_at FROM admins WHERE role = 'admin' ORDER BY created_at DESC"
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur serveur" });
  }
});

// POST /api/admins - Inviter un nouvel admin
router.post("/", verifyToken, checkAdmin, async (req, res) => {
  try {
    const email = typeof req.body?.email === "string" ? req.body.email.trim() : "";

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: "Email invalide" });
    }

    const { rows: existing } = await pool.query("SELECT id FROM admins WHERE email = $1", [email]);
    if (existing.length > 0) {
      return res.status(400).json({ error: "Cet email existe déjà" });
    }

    const { token, tokenHash, expires } = createResetToken();

    // Compte inactif tant que le mot de passe n'est pas défini
    const { rows: newAdmin } = await pool.query(
      `INSERT INTO admins (email, password_hash, role, is_active, password_reset_token, password_reset_expires)
       VALUES ($1, $2, 'admin', false, $3, $4)
       RETURNING id, email`,
      [email, INVITE_PLACEHOLDER, tokenHash, expires]
    );

    const resetLink = `${frontendUrl}/set-password?token=${token}`;
    await transporter.sendMail({
      from: process.env.SMTP_FROM_NOREPLY,
      to: email,
      subject: "Invitation - Batala La Rochelle Admin",
      html: `
        <h2>Bienvenue!</h2>
        <p>Vous avez été invité à rejoindre l'administration du site Batala La Rochelle.</p>
        <p><a href="${resetLink}">Définir votre mot de passe</a></p>
        <p>Ce lien expire dans 24 heures.</p>
      `,
    });

    res.status(201).json({
      success: true,
      message: "Admin créé et email d'invitation envoyé",
      admin: newAdmin[0],
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur serveur" });
  }
});

// PATCH /api/admins/:id/toggle-active - Activer/désactiver un admin
router.patch("/:id/toggle-active", verifyToken, checkAdmin, async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: "Identifiant invalide" });

    if (id === req.user.id) {
      return res.status(403).json({ error: "Impossible de modifier son propre compte" });
    }

    const { rows: admin } = await pool.query("SELECT is_active, role FROM admins WHERE id = $1", [id]);
    if (!admin.length) {
      return res.status(404).json({ error: "Admin non trouvé" });
    }
    if (admin[0].role === "superadmin") {
      return res.status(403).json({ error: "Impossible de modifier un superadmin" });
    }

    const nextActive = !admin[0].is_active;
    // À la désactivation, on invalide aussi tout lien de mot de passe en cours
    const { rows: updated } = await pool.query(
      `UPDATE admins SET
         is_active = $1,
         password_reset_token = CASE WHEN $1 THEN password_reset_token ELSE NULL END,
         password_reset_expires = CASE WHEN $1 THEN password_reset_expires ELSE NULL END,
         updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING id, email, is_active`,
      [nextActive, id]
    );

    res.json(updated[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur serveur" });
  }
});

// POST /api/admins/verify-token - Vérifier le token
router.post("/verify-token", passwordTokenLimiter, async (req, res) => {
  try {
    const { token } = req.body || {};
    if (typeof token !== "string" || !token) {
      return res.status(400).json({ error: "Token manquant" });
    }

    const { rows } = await pool.query(
      "SELECT id, email FROM admins WHERE password_reset_token = $1 AND password_reset_expires > CURRENT_TIMESTAMP",
      [hashToken(token)]
    );

    if (!rows.length) {
      return res.status(400).json({ error: "Token invalide ou expiré" });
    }

    res.json({ valid: true, admin: rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur serveur" });
  }
});

// PATCH /api/admins/set-password - Définir le mot de passe avec le token reçu par e-mail
router.patch("/set-password", passwordTokenLimiter, async (req, res) => {
  try {
    const { token, password } = req.body || {};

    if (typeof token !== "string" || !token || !password) {
      return res.status(400).json({ error: "Token et password requis" });
    }
    const pwdError = passwordError(password);
    if (pwdError) {
      return res.status(400).json({ error: pwdError });
    }

    const { rows } = await pool.query(
      "SELECT id FROM admins WHERE password_reset_token = $1 AND password_reset_expires > CURRENT_TIMESTAMP",
      [hashToken(token)]
    );
    if (!rows.length) {
      return res.status(400).json({ error: "Token invalide ou expiré" });
    }

    const passwordHash = await argon2.hash(password);

    // Active le compte seulement s'il s'agit d'une invitation ;
    // un compte désactivé reste désactivé
    await pool.query(
      `UPDATE admins SET
        is_active = CASE WHEN password_hash = $3 THEN true ELSE is_active END,
        password_hash = $1,
        password_reset_token = NULL,
        password_reset_expires = NULL,
        updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [passwordHash, rows[0].id, INVITE_PLACEHOLDER]
    );

    res.json({ success: true, message: "Password défini avec succès" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur serveur" });
  }
});

// PATCH /api/admins/:id/password - Un admin change son propre mot de passe
router.patch("/:id/password", verifyToken, checkAdmin, async (req, res) => {
  try {
    const id = parseId(req.params.id);
    const { currentPassword, newPassword } = req.body || {};

    if (!id || req.user.id !== id) {
      return res.status(403).json({ error: "Non autorisé" });
    }

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: "Passwords requis" });
    }
    const pwdError = passwordError(newPassword);
    if (pwdError) {
      return res.status(400).json({ error: pwdError });
    }

    const { rows } = await pool.query("SELECT password_hash FROM admins WHERE id = $1", [id]);
    if (!rows.length) {
      return res.status(404).json({ error: "Admin non trouvé" });
    }

    let valid = false;
    try {
      valid = await argon2.verify(rows[0].password_hash, String(currentPassword));
    } catch {
      valid = false;
    }
    if (!valid) {
      return res.status(401).json({ error: "Password actuel incorrect" });
    }

    const newHash = await argon2.hash(newPassword);
    await pool.query(
      `UPDATE admins SET password_hash = $1, password_reset_token = NULL, password_reset_expires = NULL,
        updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
      [newHash, id]
    );

    res.json({ success: true, message: "Password modifié avec succès" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur serveur" });
  }
});

module.exports = router;
