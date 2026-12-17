/**
 * Démo du Tour : clients fictifs (coordonnées en « exemple ») et leurs contacts, rattachés aux prestations
 * de l'agenda de démonstration par leur titre.
 */
const { organisation } = require("../config/organisation");

// [type, nom, adresse, code postal, ville, SIRET fictif, e-mail, téléphone, contacts [nom, rôle, téléphone], prestations]
const CLIENTS = [
  [
    "collectivite",
    "Mairie de Ville-Exemple",
    "1 place de la Mairie",
    organisation.demo.place.postalCode,
    "Ville-Exemple",
    "000 000 000 00011",
    "animation@ville-exemple.fr",
    "05 00 00 00 11",
    [
      ["Claire Exemple", "Service animation", "06 00 00 00 11"],
      ["Paul Exemple", "Élu à la culture", null],
    ],
    ["Carnaval de Ville-Exemple", "Inauguration de la médiathèque", "Téléthon des écoles", "Fête du nautisme"],
  ],
  [
    "association",
    "Comité des fêtes du Moulin",
    "Parc du Moulin",
    organisation.demo.place.postalCode,
    "Ville-Exemple",
    null,
    "comite.moulin@exemple.fr",
    null,
    [["Nadia Exemple", "Présidente", "06 00 00 00 22"]],
    ["Fête de quartier"],
  ],
  [
    "association",
    "Union des commerçants Exemple",
    "Place du Marché",
    organisation.demo.place.postalCode,
    "Ville-Exemple",
    "000 000 000 00033",
    "commercants@exemple.fr",
    "05 00 00 00 33",
    [["Marc Exemple", "Trésorier", "06 00 00 00 33"]],
    ["Marché de Noël"],
  ],
  [
    "entreprise",
    "Agence Événements Exemple",
    "8 quai de l'Exemple",
    organisation.demo.place.postalCode,
    organisation.demo.place.city,
    "000 000 000 00044",
    "contact@agence-exemple.fr",
    "05 00 00 00 44",
    [],
    ["Festival des cultures du monde"],
  ],
];

const seedClients = async (db) => {
  for (const [kind, name, address, postalCode, city, siret, email, phone, contacts, prestations] of CLIENTS) {
    const { rows } = await db.query(
      `INSERT INTO clients (kind, name, address, postal_code, city, siret, email, phone)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [kind, name, address, postalCode, city, siret, email, phone],
    );
    const clientId = rows[0].id;
    let organizer = null;
    for (const [i, [contact, role, mobile]] of contacts.entries()) {
      const { rows: created } = await db.query(
        "INSERT INTO client_contacts (client_id, name, role, phone, is_primary) VALUES ($1, $2, $3, $4, $5) RETURNING id",
        [clientId, contact, role, mobile, i === 0],
      );
      if (i === 0) organizer = created[0].id;
    }
    await db.query("UPDATE events SET client_id = $1, client_contact_id = $2 WHERE kind = 'prestation' AND title = ANY($3)", [
      clientId,
      organizer,
      prestations,
    ]);
  }
  return CLIENTS.length;
};

module.exports = { seedClients };
