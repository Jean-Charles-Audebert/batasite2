/**
 * Démo des défraiements : barème des véhicules et demandes fictives sur la dernière prestation passée,
 * dont celles du profil « Membre » (présent à la prestation) avec un ticket de péage fictif.
 */
const { receiptImage } = require("./receiptImage");

// [libellé, €/km, personnes à bord au minimum]
const VEHICLES = [
  ["Voiture (covoiturage)", 0.25, 3],
  ["Camion des instruments", 0.35, null],
];

// [profil de démo ou rang d'un autre présent, type, libellé, véhicule, km aller-retour, personnes, montant, ticket]
const CLAIMS = [
  ["membre", "trajet", "Covoiturage depuis La Rochelle", 0, 64, 4, null, null],
  ["membre", "frais", "Péage", null, null, null, 6.4, "AUTOROUTE EXEMPLE"],
  [0, "trajet", "Camion : aller-retour avec les instruments", 1, 72, null, null, null],
  [1, "frais", "Parking", null, null, null, 8, "PARKING DU CENTRE"],
];

const seedClaims = async (db) => {
  await db.query("TRUNCATE vehicle_types RESTART IDENTITY CASCADE");
  for (const [label, rate, min] of VEHICLES) {
    await db.query("INSERT INTO vehicle_types (label, rate_per_km, min_passengers) VALUES ($1, $2, $3)", [label, rate, min]);
  }
  const { rows: events } = await db.query(
    `SELECT id, to_char(starts_at, 'YYYY-MM-DD') AS day FROM events
      WHERE kind = 'prestation' AND status = 'confirme' AND starts_at < now() ORDER BY starts_at DESC LIMIT 1`,
  );
  if (!events.length) return 0;
  const event = events[0];
  const { rows: member } = await db.query("SELECT id FROM users WHERE demo_persona = 'membre'");
  await db.query(
    `INSERT INTO event_responses (event_id, user_id, answer, pupitre) VALUES ($1, $2, 'present', 'caixa')
     ON CONFLICT (event_id, user_id) DO UPDATE SET answer = 'present', pupitre = 'caixa'`,
    [event.id, member[0].id],
  );
  const { rows: others } = await db.query(
    `SELECT r.user_id FROM event_responses r JOIN users u ON u.id = r.user_id
      WHERE r.event_id = $1 AND r.answer = 'present' AND u.demo_persona IS NULL ORDER BY r.user_id LIMIT 2`,
    [event.id],
  );
  const { rows: vehicles } = await db.query("SELECT id, rate_per_km FROM vehicle_types ORDER BY id");
  let count = 0;
  for (const [who, kind, label, vehicle, km, passengers, amount, shop] of CLAIMS) {
    const userId = who === "membre" ? member[0].id : others[who]?.user_id;
    if (!userId) continue;
    const v = vehicles[vehicle];
    const { rows } = await db.query(
      `INSERT INTO expense_claims (event_id, user_id, kind, label, vehicle_type_id, distance_km, passengers, rate_per_km, amount)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [
        event.id,
        userId,
        kind,
        label,
        v?.id ?? null,
        km,
        passengers,
        v?.rate_per_km ?? null,
        amount ?? Math.round(km * v.rate_per_km * 100) / 100,
      ],
    );
    if (shop) {
      const content = await receiptImage({ shop, label, amount, day: event.day });
      await db.query(
        `INSERT INTO treasury_attachments (claim_id, name, mime, size, content, uploaded_by)
         VALUES ($1, $2, 'image/webp', $3, $4, $5)`,
        [rows[0].id, `ticket-${label.toLowerCase()}.webp`, content.length, content, userId],
      );
    }
    count += 1;
  }
  return count;
};

module.exports = { seedClaims };
