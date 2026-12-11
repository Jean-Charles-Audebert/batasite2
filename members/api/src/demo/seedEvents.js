/**
 * Jeu de démo de l'agenda : lieux habituels et quelques événements, datés par rapport à aujourd'hui
 * pour que la démo montre toujours des événements à venir.
 */
const VENUES = [
  ["Salle municipale de Laleu", "Rue du Jura, La Rochelle"],
  ["Salle municipale de Villeneuve", "Avenue Billaud-Varenne, La Rochelle"],
  ["Plage de la Concurrence", "Avenue Michel Crépeau, La Rochelle"],
  ["Salle polyvalente du Parc", "Ville-Exemple"],
];

// [type, titre, jours à partir d'aujourd'hui, début, fin, lieu habituel (index) ou lieu ponctuel, statut, description]
const EVENTS = [
  ["prestation", "Carnaval de Ville-Exemple", 23, "14:00", "18:00", "Place de la Mairie, Ville-Exemple", "confirme", "Déambulation dans le centre, puis statique sur la place."],
  ["prestation", "Fête de quartier", 51, "16:00", "19:30", "Parc du Moulin, Ville-Exemple", "confirme", null],
  ["autre", "Assemblée générale", 37, "19:00", "21:30", 3, "confirme", "Bilan de la saison et élection du bureau. Pot à la fin !"],
  ["repetition", "Répétition exceptionnelle à la plage", 16, "10:00", "12:00", 2, "annule", "Annulée : grande marée."],
  ["prestation", "Marché de Noël", -12, "15:00", "17:00", "Place du Marché, Ville-Exemple", "confirme", null],
];

// Jour J (heure de Paris) + n jours, à l'heure donnée
const at = (time) => `((now() AT TIME ZONE 'Europe/Paris')::date + $1::int + ${time}::time) AT TIME ZONE 'Europe/Paris'`;

const seedEvents = async (db, creatorId) => {
  const venueIds = [];
  for (const [name, address] of VENUES) {
    const { rows } = await db.query("INSERT INTO venues (name, address) VALUES ($1, $2) RETURNING id", [name, address]);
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
  return { venues: venueIds.length, events: EVENTS.length };
};

module.exports = { seedEvents };
