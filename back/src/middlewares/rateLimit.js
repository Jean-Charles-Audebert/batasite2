const { rateLimit } = require("express-rate-limit");

/**
 * Limitation de requêtes par IP sur les routes publiques sensibles.
 * L'IP réelle dépend de "trust proxy" (voir config/app.js, TRUST_PROXY).
 */
const make = (windowMinutes, limit, message, extra = {}) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: message },
    ...extra,
  });

// Connexion : 10 échecs / 15 min (les connexions réussies ne comptent pas)
const loginLimiter = make(15, 10, "Trop de tentatives de connexion, réessayez dans 15 minutes", {
  skipSuccessfulRequests: true,
});

// Demande de réinitialisation de mot de passe : 5 / heure
const passwordResetRequestLimiter = make(60, 5, "Trop de demandes, réessayez plus tard");

// Vérification de token et définition du mot de passe : 20 / 15 min
const passwordTokenLimiter = make(15, 20, "Trop de tentatives, réessayez plus tard");

// Formulaire de contact : 5 messages / heure
const contactLimiter = make(60, 5, "Trop de messages envoyés, réessayez plus tard");

module.exports = {
  loginLimiter,
  passwordResetRequestLimiter,
  passwordTokenLimiter,
  contactLimiter,
};
