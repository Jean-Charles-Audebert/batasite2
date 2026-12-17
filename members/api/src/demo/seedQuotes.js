/**
 * Démo des devis : un par statut, sur les clients fictifs. Le devis envoyé a une relance en retard,
 * pour montrer la liste « à relancer ». Celui du Téléthon, accepté et joué, reste à facturer ;
 * celui du Festival vient d'être envoyé ; celui de la Fête du nautisme, accepté, a créé sa prestation (à compléter).
 */
const { organisation } = require("../config/organisation");

// [client, prestation de l'agenda ou null, objet, jours depuis la création, statut, jours avant/après l'envoi, lignes]
const QUOTES = [
  ["Mairie de Ville-Exemple", null, "Fête de la musique", -200, "refuse", 2, [["Déambulation (1 h 30)", 1, 300]]],
  [
    "Mairie de Ville-Exemple",
    "Carnaval de Ville-Exemple",
    "Carnaval de Ville-Exemple",
    -45,
    "accepte",
    3,
    [
      ["Déambulation dans le centre (2 h)", 1, 250],
      ["Prestation statique sur la place (45 min)", 1, 100],
    ],
  ],
  [
    "Union des commerçants Exemple",
    "Marché de Noël",
    "Animation du Marché de Noël",
    -60,
    "accepte",
    1,
    [["Déambulation (2 h)", 1, 200]],
  ],
  [
    "Comité des fêtes du Moulin",
    "Fête de quartier",
    "Fête de quartier du Moulin",
    -22,
    "envoye",
    2,
    [
      ["Déambulation dans le parc (1 h 30)", 1, 280],
      ["Atelier découverte des percussions (30 min)", 1, 80],
    ],
  ],
  [
    "Agence Événements Exemple",
    null,
    "Soirée d'entreprise",
    -3,
    "brouillon",
    null,
    [
      ["Show percussions (45 min)", 1, 450],
      ["Frais de déplacement (km aller-retour)", 120, 0.4],
    ],
  ],
  [
    "Mairie de Ville-Exemple",
    "Téléthon des écoles",
    "Téléthon des écoles",
    -40,
    "accepte",
    2,
    [
      ["Animation percussions (1 h 30)", 1, 220],
      ["Frais de déplacement (km aller-retour)", 75, 0.4],
    ],
  ],
  [
    "Agence Événements Exemple",
    "Festival des cultures du monde",
    "Festival des cultures du monde",
    -10,
    "envoye",
    2,
    [
      ["Deux passages sur scène (2 × 30 min)", 1, 500],
      ["Frais de déplacement (km aller-retour)", 75, 0.4],
    ],
  ],
  ["Mairie de Ville-Exemple", "Fête du nautisme", "Fête du nautisme", -14, "accepte", 2, [["Déambulation sur le port (1 h 30)", 1, 300]]],
];

// Coordonnées fictives de l'association, pour l'en-tête et le pied de page des devis
const ORGANIZATION = {
  name: organisation.demo.place.quoteName || organisation.name,
  address: "1 rue de l'Exemple",
  postal_code: organisation.demo.place.postalCode,
  city: organisation.demo.place.city,
  email: organisation.demo.place.quoteEmail,
  phone: "05 00 00 00 00",
  website: null,
  siret: "000 000 000 00000",
  rna: "W000000000",
  legal_notes: "Association loi 1901 (coordonnées fictives de démonstration) — TVA non applicable, article 293 B du CGI.",
  quote_terms:
    "Repas et boissons pour les musiciens à la charge de l'organisateur. Acompte de 30 % à la signature, solde à réception " +
    "de la facture. Devis à retourner daté et signé, avec la mention « Bon pour accord ».",
  invoice_terms:
    "Paiement à 30 jours par virement (IBAN fictif FR76 0000 0000 0000 0000 0000 000) ou par chèque à l'ordre de " +
    `${organisation.demo.place.quoteName || organisation.name}. Pas d'escompte pour paiement anticipé. Clients professionnels : en cas de retard, pénalités au taux ` +
    "d'intérêt légal et indemnité forfaitaire de 40 € pour frais de recouvrement.",
  payment_days: 30,
};

const seedQuotes = async (db) => {
  const keys = Object.keys(ORGANIZATION);
  await db.query(
    `UPDATE organization SET ${keys.map((k, i) => `${k} = $${i + 1}`).join(", ")}`,
    keys.map((k) => ORGANIZATION[k]),
  );
  const counters = {};
  for (const [clientName, eventTitle, title, created, status, sentAfter, lines] of QUOTES) {
    const { rows: client } = await db.query(
      `SELECT c.id, (SELECT id FROM client_contacts WHERE client_id = c.id AND is_primary) AS contact
         FROM clients c WHERE c.name = $1`,
      [clientName],
    );
    const { rows: event } = await db.query(
      "SELECT id, starts_at::date AS day, coalesce(place, '') AS place FROM events WHERE title = $1 AND kind = 'prestation'",
      [eventTitle],
    );
    const createdOn = new Date(Date.now() + created * 86400000);
    const year = createdOn.getFullYear();
    counters[year] = (counters[year] || 0) + 1;
    const sent = status !== "brouillon";
    const { rows } = await db.query(
      `INSERT INTO quotes (number, client_id, contact_id, event_id, title, event_day, place, status, issued_on, valid_until,
                           decided_on, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8,
               CASE WHEN $9 THEN $10::date + $11::int END, CASE WHEN $9 THEN $10::date + $11::int + 30 END,
               CASE WHEN $8 IN ('accepte', 'refuse') THEN $10::date + $11::int + 10 END, $10::date)
       RETURNING id, issued_on`,
      [
        `D-${year}-${String(counters[year]).padStart(4, "0")}`,
        client[0].id,
        client[0].contact,
        event[0]?.id ?? null,
        title,
        event[0]?.day ?? null,
        event[0]?.place || null,
        status,
        sent,
        createdOn.toISOString().slice(0, 10),
        sentAfter ?? 0,
      ],
    );
    for (const [position, [label, quantity, unitPrice]] of lines.entries()) {
      await db.query("INSERT INTO quote_lines (quote_id, position, label, quantity, unit_price) VALUES ($1, $2, $3, $4, $5)", [
        rows[0].id,
        position,
        label,
        quantity,
        unitPrice,
      ]);
    }
    if (sent) {
      await db.query(
        `INSERT INTO quote_reminders (quote_id, due_on, note, done_at)
         VALUES ($1, $2::date + 15, 'Relancer le client si le devis n''est pas revenu', CASE WHEN $3 <> 'envoye' THEN now() END)`,
        [rows[0].id, rows[0].issued_on, status],
      );
    }
  }
  return QUOTES.length;
};

module.exports = { seedQuotes };
