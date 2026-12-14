/**
 * Journal d'activité : connexions, pages vues et erreurs. L'écriture ne fait jamais échouer la requête en cours.
 * Les échecs de connexion ne gardent l'adresse saisie que si elle correspond à un compte (rattaché au membre).
 */
const { pool } = require("../db/pool");

const record = (kind, { userId = null, path = null, detail = null } = {}) =>
  pool
    .query("INSERT INTO activity_log (kind, user_id, path, detail) VALUES ($1, $2, $3, $4)", [
      kind,
      userId,
      path,
      detail ? JSON.stringify(detail) : null,
    ])
    .catch((err) => console.error("Journal d'activité :", err.message));

const SYSTEMS = [
  [/iPhone|iPad/, "iPhone/iPad"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/Mac OS/, "Mac"],
  [/Linux/, "Linux"],
];
const BROWSERS = [
  [/Edg\//, "Edge"],
  [/Firefox|FxiOS/, "Firefox"],
  [/Chrome|CriOS/, "Chrome"],
  [/Safari/, "Safari"],
];
const pick = (list, ua) => list.find(([re]) => re.test(ua))?.[1];

// Appareil lisible d'après le navigateur (« iPhone/iPad · Safari »), sans garder l'empreinte complète
const device = (req) => {
  const ua = req.get("user-agent") || "";
  return [pick(SYSTEMS, ua), pick(BROWSERS, ua)].filter(Boolean).join(" · ") || "Appareil inconnu";
};

// Connexion réussie (mot de passe, lien d'activation ou profil de démo)
const recordLogin = (req, member, via) => record("connexion", { userId: member.id, detail: { device: device(req), via } });

const recordFailedLogin = (req, userId, reason) => record("echec", { userId, detail: { device: device(req), reason } });

// Erreur serveur (5xx), notée avant la réponse d'erreur
const recordServerErrors = (err, req, res, next) => {
  if ((err.status || err.statusCode || 500) >= 500) {
    record("erreur", {
      userId: req.member?.id ?? null,
      path: req.originalUrl.slice(0, 300),
      detail: { source: "api", method: req.method, message: String(err.message).slice(0, 500) },
    });
  }
  next(err);
};

module.exports = { record, recordLogin, recordFailedLogin, recordServerErrors };
