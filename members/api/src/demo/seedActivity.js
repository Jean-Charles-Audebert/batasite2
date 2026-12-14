/**
 * Démo du journal d'activité : dix jours de connexions des profils de démonstration, chacune suivie de son parcours
 * (pages vues), deux échecs de connexion et deux erreurs (API et navigateur), pour que chaque vue ait à montrer.
 */
const HOUR = 3600 * 1000;

const DEVICES = ["iPhone/iPad · Safari", "Android · Chrome", "Windows · Edge", "Mac · Safari"];

// [profil, appareil, il y a combien d'heures, pages vues] ; « :prestation » et « :devis » sont remplacés par des ids
const SESSIONS = [
  ["membre", 0, 220, ["/", "/agenda", "/agenda/:prestation", "/moi"]],
  ["elu_tour", 2, 190, ["/gestion", "/gestion/tour/devis", "/gestion/tour/devis/:devis", "/gestion/tour/factures"]],
  ["meneur", 1, 150, ["/agenda", "/agenda/:prestation", "/agenda/statistiques"]],
  ["elu_tresorerie", 3, 120, ["/gestion", "/gestion/tresorerie/defraiements", "/gestion/tresorerie/prestations"]],
  ["elu_costume", 1, 70, ["/costumes", "/costumes/dotations", "/costumes/suivi"]],
  ["membre", 0, 30, ["/agenda", "/agenda/:prestation", "/instruments"]],
  ["elu_tour", 2, 6, ["/gestion", "/gestion/tour/devis", "/gestion/tour/devis/:devis"]],
];

const seedActivity = async (db) => {
  const ids = async (sql) => (await db.query(sql)).rows.map((r) => r.id);
  const personas = Object.fromEntries(
    (await db.query("SELECT demo_persona, id FROM users WHERE demo_persona IS NOT NULL")).rows.map((r) => [r.demo_persona, r.id]),
  );
  const [prestation] = await ids(
    "SELECT id FROM events WHERE kind = 'prestation' AND starts_at > now() ORDER BY starts_at LIMIT 1",
  );
  const [quote] = await ids("SELECT id FROM quotes WHERE status = 'envoye' ORDER BY id DESC LIMIT 1");
  const rows = [];
  const add = (hoursAgo, kind, userId, path, detail) =>
    rows.push({ at: Date.now() - hoursAgo * HOUR, kind, userId, path, detail });

  for (const [persona, device, hoursAgo, pages] of SESSIONS) {
    const userId = personas[persona];
    add(hoursAgo, "connexion", userId, null, { device: DEVICES[device], via: "mot de passe" });
    pages.forEach((page, i) =>
      add(hoursAgo - (i + 1) * 0.03, "page", userId, page.replace(":prestation", prestation).replace(":devis", quote)),
    );
  }
  add(100, "echec", personas.membre, null, { device: DEVICES[0], reason: "mot de passe incorrect" });
  add(48, "echec", null, null, { device: DEVICES[2], reason: "adresse inconnue" });
  add(119.9, "erreur", personas.elu_tresorerie, "/api/tresorerie/prestations?exercice=2026-2027", {
    source: "api",
    method: "GET",
    message: "Connexion à la base interrompue (exemple de démonstration)",
  });
  add(29.9, "erreur", personas.membre, "/instruments", {
    source: "web",
    message: "Cannot read properties of undefined (reading 'code') (exemple de démonstration)",
  });

  rows.sort((a, b) => a.at - b.at);
  for (const r of rows) {
    await db.query("INSERT INTO activity_log (kind, user_id, path, detail, created_at) VALUES ($1, $2, $3, $4, $5)", [
      r.kind,
      r.userId ?? null,
      r.path,
      r.detail ? JSON.stringify(r.detail) : null,
      new Date(r.at),
    ]);
  }
  return rows.length;
};

module.exports = { seedActivity };
