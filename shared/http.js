/**
 * Utilitaires HTTP communs (sans dépendance).
 */

// IP réelle du visiteur : derrière Cloudflare (serveur joignable UNIQUEMENT via Cloudflare)
// on lit CF-Connecting-IP, sinon l'IP résolue par Express selon "trust proxy".
const clientIp = (behindCloudflare) => (req) => {
  if (behindCloudflare) {
    const cfIp = req.headers["cf-connecting-ip"];
    if (typeof cfIp === "string" && cfIp.trim()) return cfIp.trim();
  }
  return req.ip;
};

// Erreur métier avec statut HTTP
class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// Gestionnaire d'erreurs final : détail masqué en production pour les erreurs internes
const errorHandler = (isProduction) =>
  // eslint-disable-next-line no-unused-vars
  (err, req, res, next) => {
    const status = err.status || err.statusCode || 500;
    if (status >= 500) console.error(err);
    const message = status >= 500 && isProduction ? "Erreur serveur" : err.message || "Erreur serveur";
    res.status(status).json({ error: message, ...(err.details && status < 500 ? { details: err.details } : {}) });
  };

// Lit une variable d'environnement obligatoire
const requireEnv = (name, { minLength = 1 } = {}) => {
  const value = process.env[name];
  if (!value || value.length < minLength) {
    throw new Error(`Variable d'environnement ${name} manquante ou trop courte (min. ${minLength})`);
  }
  return value;
};

module.exports = { clientIp, HttpError, errorHandler, requireEnv };
