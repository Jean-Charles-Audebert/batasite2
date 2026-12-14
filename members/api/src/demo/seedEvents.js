/**
 * Jeu de démo de l'agenda : lieux habituels, répétitions du lundi et du mercredi sur la saison,
 * et quelques événements datés par rapport à aujourd'hui pour que la démo en montre toujours à venir.
 */
const { generate } = require("../events/series");
// [nom, adresse, latitude, longitude] ; la salle de Ville-Exemple n'a pas de position (pas de carte)
const VENUES = [
  ["Salle municipale de Laleu", "Rue du Jura, La Rochelle", 46.1735, -1.1866],
  ["Salle municipale de Villeneuve", "Avenue Billaud-Varenne, La Rochelle", 46.1492, -1.1225],
  ["Plage de la Concurrence", "Avenue Michel Crépeau, La Rochelle", 46.1546, -1.1597],
  ["Salle polyvalente du Parc", "Ville-Exemple", null, null],
];

// [type, titre, jours à partir d'aujourd'hui, début, fin, lieu habituel (index) ou lieu ponctuel, statut, description]
const EVENTS = [
  ["prestation", "Carnaval de Ville-Exemple", 23, "14:00", "18:00", "Place de la Mairie, Ville-Exemple", "confirme", "Déambulation dans le centre, puis statique sur la place."],
  ["prestation", "Fête de quartier", 51, "16:00", "19:30", "Parc du Moulin, Ville-Exemple", "a_confirmer", "L'organisateur attend nos dispos pour confirmer."],
  ["autre", "Assemblée générale", 37, "19:00", "21:30", 3, "confirme", "Bilan de la saison et élection du bureau. Pot à la fin !"],
  ["repetition", "Répétition exceptionnelle à la plage", 16, "10:00", "12:00", 2, "annule", "Annulée : grande marée."],
  ["prestation", "Inauguration de la médiathèque", 8, "11:00", "12:00", "Médiathèque, Ville-Exemple", "confirme", "Réponses closes : à moins de deux semaines."],
  ["membre", "Galette des rois", 27, "19:00", "22:00", "Salle du Parc, Ville-Exemple", "confirme", "Chacun apporte une galette ou de quoi boire. Fève dorée pour le meilleur roulement !"],
  ["membre", "Restau après le Marché de Noël", -12, "18:00", "20:00", "Crêperie du port, La Rochelle", "confirme", "On se retrouve après la presta !"],
  ["prestation", "Marché de Noël", -12, "15:00", "17:00", "Place du Marché, Ville-Exemple", "confirme", null],
  ["prestation", "Téléthon des écoles", -5, "10:00", "11:30", "Gymnase du Parc, Ville-Exemple", "confirme", "Animation de la matinée sportive des écoles."],
  ["prestation", "Fête du nautisme", 95, "14:00", null, "Port de plaisance, Ville-Exemple", "confirme", null],
  ["prestation", "Festival des cultures du monde", 72, "15:00", "19:00", "Jardin public, Ville-Exemple", "a_confirmer", "Deux passages sur la grande scène, si le devis est accepté."],
];

// Détails pratiques des prestations (fictifs)
const DETAILS = {
  // Position connue et date proche : la démo montre la carte et la météo
  "Inauguration de la médiathèque": { latitude: 46.1528, longitude: -1.1561 },
  "Carnaval de Ville-Exemple": {
    latitude: 46.1594,
    longitude: -1.1514,
    meeting_time: "13:15",
    departure_time: "12:30",
    fee_amount: 350,
    meal: "Goûter offert par l'organisateur après la prestation",
    drinks: "Eau fournie sur le parcours",
    practical_info: "Prévoir des bouchons d'oreille et une gourde.",
    carpool_point: "Parking du stade, La Rochelle",
    parking: "Parking réservé derrière la mairie : donner le nom de l'association à l'entrée.",
    truck: true,
    bureau_notes: "Contrat signé. Facture à envoyer au service animation de la mairie après la prestation.",
  },
  "Fête de quartier": { trip_km: 30, meeting_time: "15:30", fee_note: "Selon devis", costume_top: "T-shirt noir", costume_bottom: "Jean", truck: true },
  "Marché de Noël": { fee_amount: 200, costume_top: "Pull de Noël", costume_bottom: "Pantalon noir" },
  // Créée par l'acceptation de son devis il y a deux jours : heure par défaut, détails à compléter
  "Fête du nautisme": { fee_amount: 300, details_pending: true },
  "Téléthon des écoles": { fee_amount: 250, trip_km: 75, meeting_time: "09:15" },
  "Festival des cultures du monde": { latitude: 46.1567, longitude: -1.1543, fee_note: "Selon devis", meeting_time: "13:30", truck: true },
};

// Date limite de réponse : [titre, jours à partir d'aujourd'hui]. Celle du Carnaval est assez proche
// pour que les relances partent dès le démarrage de la démo.
const RESPOND_BY = [
  ["Carnaval de Ville-Exemple", 2],
  ["Fête de quartier", 30],
  ["Inauguration de la médiathèque", -10],
];

// Programme du Carnaval : [début, fin, type, lieu]
const CARNAVAL_SETS = [
  ["14:00", "15:30", "deambulation", "Centre-ville, départ place de la Mairie"],
  ["16:00", "16:45", "statique", "Place de la Mairie"],
  ["17:15", "18:00", "deambulation", "Retour vers le parc"],
];

// Jour J (heure de Paris) + n jours, à l'heure donnée
const at = (time) => `((now() AT TIME ZONE 'Europe/Paris')::date + $1::int + ${time}::time) AT TIME ZONE 'Europe/Paris'`;

// [titre, jour (1 = lundi), début, fin, lieu habituel (index)] sur la saison en cours, jusqu'à fin juin
const SERIES = [
  ["Répétition du lundi", 1, "19:00", "21:00", 0],
  ["Répétition du mercredi", 3, "19:00", "22:00", 1],
];
const SEASON = ["2026-09-28", "2027-06-30"];

// Particularités de quelques séances à venir : n-ième séance de la série (0 = la prochaine)
const SERIES_TWEAKS = [
  [1, 0, "UPDATE events SET theme = 'Atelier chorée' WHERE id = $1"],
  [0, 1, "UPDATE events SET status = 'annule', description = 'Salle indisponible (élections).' WHERE id = $1"],
  [1, 2, "UPDATE events SET theme = 'Filage du carnaval' WHERE id = $1"],
];

const seedSeries = async (db, venueIds, creatorId) => {
  const ids = [];
  for (const [title, weekday, start, end, venue] of SERIES) {
    const { rows } = await db.query(
      `INSERT INTO event_series (title, weekday, start_time, end_time, venue_id, starts_on, ends_on)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [title, weekday, start, end, venueIds[venue], ...SEASON]
    );
    ids.push(rows[0].id);
    await generate(db, rows[0].id, SEASON[0], creatorId);
  }
  for (const [series, rank, sql] of SERIES_TWEAKS) {
    const { rows } = await db.query(
      "SELECT id FROM events WHERE series_id = $1 AND starts_at > now() ORDER BY starts_at OFFSET $2 LIMIT 1",
      [ids[series], rank]
    );
    if (rows.length) await db.query(sql, [rows[0].id]);
  }
};

// Meneurs : à tour de rôle parmi les meneurs de l'association ; un invité extérieur une fois
const seedLeaders = async (db) => {
  const { rows: meneurs } = await db.query(
    `SELECT ur.user_id AS id FROM user_roles ur JOIN roles r ON r.id = ur.role_id
      JOIN users u ON u.id = ur.user_id AND u.status = 'actif'
     WHERE r.key = 'meneur' ORDER BY u.demo_persona IS NULL, ur.user_id`
  );
  const { rows: events } = await db.query("SELECT id, kind FROM events WHERE status IN ('confirme', 'a_confirmer') AND kind <> 'membre' ORDER BY starts_at");
  for (const [i, e] of events.entries()) {
    const count = e.kind === "prestation" ? 2 : 1;
    for (let k = 0; k < count; k += 1) {
      await db.query("INSERT INTO event_leaders (event_id, user_id, position) VALUES ($1, $2, $3)", [
        e.id,
        meneurs[(i + k * 3) % meneurs.length].id,
        k,
      ]);
    }
  }
  const { rows: guest } = await db.query(
    "SELECT id FROM events WHERE kind = 'repetition' AND status IN ('confirme', 'a_confirmer') AND starts_at > now() ORDER BY starts_at OFFSET 3 LIMIT 1"
  );
  if (guest.length) await db.query("INSERT INTO event_leaders (event_id, name, position) VALUES ($1, 'Mestre Lucas (invité)', 1)", [guest[0].id]);
};

// Réponses de démo, passés compris, de façon reproductible : chaque membre actif a son assiduité (il répond
// à 40 à 90 % des événements), pour un classement des présences parlant. La persona « membre » ne répond à rien d'à venir, pour essayer ; ses présences passées remplissent ses statistiques.
const seedResponses = async (db) => {
  await db.query(
    `INSERT INTO event_responses (event_id, user_id, answer, pupitre)
     SELECT e.id, u.id,
            CASE WHEN (e.id * 7 + u.id * 13) % 5 = 0 THEN 'absent' ELSE 'present' END,
            CASE WHEN (e.id * 7 + u.id * 13) % 5 <> 0 AND e.kind IN ('repetition', 'prestation')
                 THEN coalesce((SELECT i.pupitre FROM instrument_assignments a JOIN instruments i ON i.id = a.instrument_id
                                 WHERE a.user_id = u.id AND a.end_date IS NULL AND a.is_primary LIMIT 1), u.pupitre) END
       FROM events e CROSS JOIN users u
      WHERE e.status IN ('confirme', 'a_confirmer') AND u.status = 'actif'
        AND (u.demo_persona IS DISTINCT FROM 'membre' OR e.starts_at < now()) AND (e.id * 7 + u.id * 3) % 10 < 4 + u.id % 6`
  );
  // Prestations : accompagnants souhaités, deux présents qui accompagnent, un invité extérieur
  await db.query("UPDATE events SET accompanists_wanted = 4 WHERE kind = 'prestation'");
  await db.query(
    `UPDATE event_responses SET accompanies = true, pupitre = NULL
      WHERE (event_id, user_id) IN (
        SELECT event_id, user_id FROM (
          SELECT r.event_id, r.user_id, row_number() OVER (PARTITION BY r.event_id ORDER BY (r.user_id * 7) % 13, r.user_id) AS n
            FROM event_responses r JOIN events e ON e.id = r.event_id
           WHERE e.kind = 'prestation' AND r.answer = 'present') ranked
        WHERE n <= 2)`
  );
  await db.query(
    `INSERT INTO event_guests (event_id, name, added_by)
     SELECT r.event_id, 'Bob', r.user_id FROM event_responses r JOIN events e ON e.id = r.event_id
      WHERE e.title = 'Carnaval de Ville-Exemple' AND r.answer = 'present' ORDER BY r.user_id LIMIT 1`
  );
};

const seedEvents = async (db, creatorId) => {
  const venueIds = [];
  for (const [name, address, latitude, longitude] of VENUES) {
    const { rows } = await db.query("INSERT INTO venues (name, address, latitude, longitude) VALUES ($1, $2, $3, $4) RETURNING id", [
      name,
      address,
      latitude,
      longitude,
    ]);
    venueIds.push(rows[0].id);
  }
  for (const [kind, title, days, start, end, where, status, description] of EVENTS) {
    const { rows } = await db.query(`SELECT ${at("$2")} AS s, ${at("$3")} AS e`, [days, start, end]);
    await db.query(
      `INSERT INTO events (kind, title, starts_at, ends_at, venue_id, place, status, description, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        kind,
        title,
        rows[0].s,
        rows[0].e,
        typeof where === "number" ? venueIds[where] : null,
        typeof where === "string" ? where : null,
        status,
        description,
        creatorId,
      ]
    );
  }
  for (const [title, details] of Object.entries(DETAILS)) {
    const keys = Object.keys(details);
    await db.query(`UPDATE events SET ${keys.map((k, n) => `${k} = $${n + 2}`).join(", ")} WHERE title = $1`, [
      title,
      ...Object.values(details),
    ]);
  }
  const { rows: carnaval } = await db.query("SELECT id FROM events WHERE title = 'Carnaval de Ville-Exemple'");
  await db.query("UPDATE events SET truck_driver_id = $2 WHERE id = $1", [carnaval[0].id, creatorId]);
  for (const [start, end, kind, place] of CARNAVAL_SETS) {
    await db.query("INSERT INTO event_sets (event_id, start_time, end_time, kind, place) VALUES ($1, $2, $3, $4, $5)", [
      carnaval[0].id,
      start,
      end,
      kind,
      place,
    ]);
  }
  for (const [title, days] of RESPOND_BY) {
    await db.query("UPDATE events SET respond_by = (now() AT TIME ZONE 'Europe/Paris')::date + $2::int WHERE title = $1", [title, days]);
  }
  // Événement proposé par la persona « membre » : elle peut le modifier ou le supprimer
  await db.query("UPDATE events SET created_by = (SELECT id FROM users WHERE demo_persona = 'membre') WHERE kind = 'membre'");
  await seedSeries(db, venueIds, creatorId);
  await seedLeaders(db);
  await seedResponses(db);
  const { rows } = await db.query("SELECT count(*)::int AS n FROM events");
  return { venues: venueIds.length, events: rows[0].n };
};

module.exports = { seedEvents };
