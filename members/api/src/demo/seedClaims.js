/**
 * Démo des défraiements : barème des véhicules et demandes fictives sur le Marché de Noël, prestation passée (dont la
 * distance aller-retour est fixée), dont celles du profil « Membre » (présent à la prestation) avec un ticket de
 * péage fictif. Les km du camion ont été corrigés par la trésorerie. Le cachet de la prestation est encaissé et la
 * demande du camion déjà validée, pour montrer le solde de la prestation. Une demande hors prestation, établie par
 * la trésorerie pour le profil « Membre », attend sa validation.
 */
const { organisation } = require("../config/organisation");
const { receiptImage } = require("./receiptImage");
const { displayName } = require("../auth/permissions");

// [libellé, €/km, personnes à bord au minimum]
const VEHICLES = [
  ["Voiture (covoiturage)", 0.25, 3],
  ["Camion des instruments", 0.35, null],
];

// Distance aller-retour de la prestation, depuis le point de covoiturage
const EVENT_KM = 64;

// [profil de démo ou rang d'un autre présent, type, libellé, véhicule, km aller-retour, personnes, montant, ticket]
const CLAIMS = [
  ["membre", "trajet", `Covoiturage depuis ${organisation.demo.place.city}`, 0, 64, 4, null, null],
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
      WHERE kind = 'prestation' AND title = 'Marché de Noël'`,
  );
  if (!events.length) return 0;
  const event = events[0];
  await db.query("UPDATE events SET trip_km = $1 WHERE id = $2", [EVENT_KM, event.id]);
  const { rows: member } = await db.query("SELECT id FROM users WHERE demo_persona = 'membre'");
  await db.query(
    `INSERT INTO event_responses (event_id, user_id, answer, pupitre) VALUES ($1, $2, 'present', $3)
     ON CONFLICT (event_id, user_id) DO UPDATE SET answer = 'present', pupitre = $3`,
    [event.id, member[0].id, organisation.demo.personaSections.membre],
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
      `INSERT INTO expense_claims (event_id, user_id, kind, label, vehicle_type_id, distance_km, passengers, rate_per_km, amount,
                                   km_by_treasury)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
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
        Boolean(km) && km !== EVENT_KM,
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
  await settlePrestation(db, event);
  return count + (await claimOutsidePrestation(db, member[0].id, vehicles[0]));
};

// Cachet encaissé une semaine après la prestation, et demande du camion validée (dépense prévue)
const settlePrestation = async (db, event) => {
  await db.query("UPDATE treasury_categories SET system_key = 'defraiements' WHERE label = 'Défraiements' AND kind = 'depense'");
  await db.query(
    `INSERT INTO treasury_entries (kind, label, amount, commission_id, category_id, due_on, status, paid_on, payment_method_id,
                                   account_id, event_id)
     SELECT 'recette', 'Cachet : ' || e.title, e.fee_amount, k.commission_id, k.id, d.day,
            CASE WHEN d.day <= CURRENT_DATE THEN 'reglee' ELSE 'prevue' END,
            CASE WHEN d.day <= CURRENT_DATE THEN d.day END,
            CASE WHEN d.day <= CURRENT_DATE THEN (SELECT id FROM payment_methods WHERE label = 'Virement') END,
            CASE WHEN d.day <= CURRENT_DATE THEN (SELECT id FROM treasury_accounts WHERE is_default) END, e.id
       FROM events e, treasury_categories k, (SELECT $2::date + 7 AS day) d
      WHERE e.id = $1 AND e.fee_amount IS NOT NULL AND k.label = 'Cachets de prestations'`,
    [event.id, event.day],
  );
  const { rows: truck } = await db.query(
    `SELECT c.id, c.amount, c.label, u.first_name, u.last_name, u.nickname FROM expense_claims c JOIN users u ON u.id = c.user_id
      WHERE c.event_id = $1 AND c.vehicle_type_id = (SELECT id FROM vehicle_types WHERE label LIKE 'Camion%')`,
    [event.id],
  );
  if (!truck.length) return;
  const { rows: entry } = await db.query(
    `INSERT INTO treasury_entries (kind, label, amount, commission_id, category_id, due_on, status, event_id)
     SELECT 'depense', $1, $2, k.commission_id, k.id, CURRENT_DATE, 'prevue', $3 FROM treasury_categories k
      WHERE k.system_key = 'defraiements' RETURNING id`,
    [`Défraiement ${displayName(truck[0])} : ${truck[0].label}`, truck[0].amount, event.id],
  );
  await db.query("UPDATE expense_claims SET status = 'validee', decided_at = now(), entry_id = $1 WHERE id = $2", [
    entry[0].id,
    truck[0].id,
  ]);
};

// Hors prestation : la trésorerie établit la demande du profil « Membre », allé chercher des instruments réparés
const claimOutsidePrestation = async (db, userId, car) => {
  if (!userId) return 0;
  const { rows: treasurer } = await db.query("SELECT id FROM users WHERE demo_persona = 'elu_tresorerie'");
  await db.query(
    `INSERT INTO expense_claims (user_id, kind, label, vehicle_type_id, distance_km, passengers, rate_per_km, amount,
                                 km_by_treasury, notes, created_by)
     VALUES ($1, 'trajet', 'Trajet chez le luthier (instruments réparés)', $2, 38, 3, $3, $4, true,
             'Aller-retour à l''atelier de réparation', $5)`,
    [userId, car.id, car.rate_per_km, Math.round(38 * car.rate_per_km * 100) / 100, treasurer[0]?.id ?? null],
  );
  return 1;
};

module.exports = { seedClaims };
