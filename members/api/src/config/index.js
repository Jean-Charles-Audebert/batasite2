/**
 * Configuration de l'API membres.
 * Toutes les valeurs viennent de l'environnement (fichier .env en dev, docker-compose en prod).
 */
const path = require("path");
const { requireEnv } = require("../../../../shared/http");

// En local, charge members/api/.env.local si présent (sans dépendance externe)
const loadLocalEnv = () => {
  if (process.env.NODE_ENV === "production") return;
  const file = path.resolve(__dirname, "../../.env.local");
  try {
    process.loadEnvFile(file);
  } catch {
    // fichier absent : on se contente de l'environnement
  }
};
loadLocalEnv();

const NODE_ENV = process.env.NODE_ENV || "development";
const IS_PRODUCTION = NODE_ENV === "production";
const IS_TEST = NODE_ENV === "test";

const config = {
  NODE_ENV,
  IS_PRODUCTION,
  IS_TEST,
  port: Number(process.env.PORT) || 5100,

  // Base : utilisateur dédié, schéma dédié (aucun accès au site vitrine)
  db: {
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || "members",
    user: process.env.DB_USER || "members_app",
    password: process.env.DB_PASSWORD || "",
    schema: process.env.DB_SCHEMA || "members",
  },

  auth: {
    // Secrets propres à l'appli membres : un jeton du site vitrine n'y est pas valable
    accessSecret: process.env.JWT_ACCESS_SECRET,
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    accessTtl: process.env.JWT_ACCESS_TTL || "15m",
    refreshTtlDays: Number(process.env.JWT_REFRESH_TTL_DAYS) || 30,
  },

  // Mode démonstration. Démo publique (DEMO_PUBLIC) : profils accessibles sans code, photos désactivées,
  // données remises à zéro chaque nuit.
  demo: {
    enabled: process.env.DEMO_MODE === "true",
    public: process.env.DEMO_MODE === "true" && process.env.DEMO_PUBLIC === "true",
    code: process.env.DEMO_CODE || "",
    resetHour: Number(process.env.DEMO_RESET_HOUR ?? 4),
  },

  // E-mails : jamais envoyés en mode démo (ils restent dans la boîte de démonstration)
  smtp: {
    host: process.env.SMTP_HOST || "",
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
    // Expéditeur des e-mails (« Nom <adresse> ») : obligatoire dès qu'un serveur SMTP est configuré
    from: process.env.SMTP_FROM || "",
  },

  frontendUrl: (process.env.FRONTEND_URL || "http://localhost:5174").replace(/\/+$/, ""),
  // Fuseau horaire de l'association : heures des répétitions, jours des événements
  timeZone: process.env.ORG_TIMEZONE || "Europe/Paris",
  // Position de l'association (coucher du soleil des prestations sans lieu situé sur la carte)
  orgPosition: { lat: Number(process.env.ORG_LATITUDE || 46.16), lon: Number(process.env.ORG_LONGITUDE || -1.15) },
  // Prévisions météo des événements (Open-Meteo) ; vide = désactivées
  weatherUrl: process.env.WEATHER_URL ?? (IS_TEST ? "" : "https://api.open-meteo.com/v1/forecast"),
  // Recherche d'un lieu sur la carte (Photon / OpenStreetMap) ; vide = désactivée ; pays proposés (codes ISO)
  geocodeUrl: process.env.GEOCODE_URL ?? (IS_TEST ? "" : "https://photon.komoot.io/api/"),
  geocodeCountries: process.env.GEOCODE_COUNTRIES || "fr",

  // Mois de début de l'exercice comptable (1 à 12) : 10 = du 1er octobre au 30 septembre
  fiscalYearStartMonth: Math.min(12, Math.max(1, Number(process.env.FISCAL_YEAR_START_MONTH || 10))),
  // Jours après leur date au bout desquels les événements proposés par les membres sont effacés
  memberEventRetentionDays: Number(process.env.MEMBER_EVENT_RETENTION_DAYS || 28),
  // Jours de conservation du journal d'activité (connexions, pages vues, erreurs)
  activityRetentionDays: Number(process.env.ACTIVITY_RETENTION_DAYS || 90),
  // Nombre de jours avant une prestation à partir duquel les membres ne modifient plus leur réponse
  responseLockDays: Number(process.env.RESPONSE_LOCK_DAYS || 14),
  trustProxy: process.env.TRUST_PROXY !== undefined ? Number(process.env.TRUST_PROXY) : IS_PRODUCTION ? 2 : 0,
  behindCloudflare: process.env.BEHIND_CLOUDFLARE === "true",
};

// Vérifications au démarrage : on refuse de tourner avec une configuration dangereuse
const validateConfig = () => {
  // Démo publique : secrets éphémères si aucun n'est fourni (les sessions ne survivent pas à un redémarrage)
  if (config.demo.public) {
    const crypto = require("crypto");
    for (const name of ["JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"]) {
      if (!process.env[name]) process.env[name] = crypto.randomBytes(32).toString("hex");
    }
  }
  config.auth.accessSecret = requireEnv("JWT_ACCESS_SECRET", { minLength: IS_PRODUCTION ? 32 : 8 });
  config.auth.refreshSecret = requireEnv("JWT_REFRESH_SECRET", { minLength: IS_PRODUCTION ? 32 : 8 });
  if (config.auth.accessSecret === config.auth.refreshSecret) {
    throw new Error("JWT_ACCESS_SECRET et JWT_REFRESH_SECRET doivent être différents");
  }
  if (IS_PRODUCTION && !config.db.password) {
    throw new Error("DB_PASSWORD obligatoire en production");
  }
  if (config.smtp.host && !config.smtp.from) {
    throw new Error("SMTP_FROM obligatoire quand SMTP_HOST est configuré (ex. : Nom de l'ensemble <noreply@domaine>)");
  }
  if (config.demo.enabled && !config.demo.public && config.demo.code.length < 6) {
    throw new Error("DEMO_CODE (6 caractères minimum) obligatoire quand DEMO_MODE=true");
  }
};

module.exports = { config, validateConfig };
