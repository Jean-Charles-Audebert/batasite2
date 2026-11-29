/**
 * Configuration centralisée du backend
 * Deux environnements : "development" (local) et "production" (VPS).
 */

const NODE_ENV = process.env.NODE_ENV || "development";
const IS_PRODUCTION = NODE_ENV === "production";

const PROD_URL = "https://batala-lr.com";
const DEV_URL = "http://localhost:5173";

// URL du frontend pour les liens envoyés par e-mail
const frontendUrl = (process.env.FRONTEND_URL || (IS_PRODUCTION ? PROD_URL : DEV_URL)).replace(/\/+$/, "");

// Origines autorisées en CORS
const extraOrigins = (process.env.CORS_ORIGINS || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const corsOrigins = IS_PRODUCTION
  ? [frontendUrl, PROD_URL, "https://www.batala-lr.com", ...extraOrigins]
  : [frontendUrl, DEV_URL, "http://127.0.0.1:5173", ...extraOrigins];

// Nombre de proxies de confiance devant Express (pour récupérer l'IP réelle)
// Prod : proxy de l'hôte -> nginx du conteneur front -> backend = 2
const trustProxy = process.env.TRUST_PROXY !== undefined
  ? Number(process.env.TRUST_PROXY)
  : IS_PRODUCTION ? 2 : 0;

/**
 * Vérifie les variables indispensables au démarrage.
 * En production, on refuse de démarrer avec des secrets manquants ou faibles.
 */
const validateEnv = () => {
  const required = ["JWT_SECRET", "JWT_REFRESH_SECRET"];
  if (IS_PRODUCTION) required.push("DB_PASSWORD");

  const missing = required.filter((k) => !process.env[k]);
  if (missing.length) {
    throw new Error(`Variables d'environnement manquantes : ${missing.join(", ")}`);
  }

  if (IS_PRODUCTION) {
    for (const k of ["JWT_SECRET", "JWT_REFRESH_SECRET"]) {
      if (process.env[k].length < 32) {
        throw new Error(`${k} doit faire au moins 32 caractères`);
      }
    }
    if (process.env.JWT_SECRET === process.env.JWT_REFRESH_SECRET) {
      throw new Error("JWT_SECRET et JWT_REFRESH_SECRET doivent être différents");
    }
  }
};

module.exports = {
  NODE_ENV,
  IS_PRODUCTION,
  corsOrigins: [...new Set(corsOrigins)],
  frontendUrl,
  trustProxy,
  validateEnv,
};
