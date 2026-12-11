/**
 * Référentiel de la trésorerie : catégories (par commission), modes de paiement, comptes, barème kilométrique
 * des véhicules, exercice comptable.
 * Une catégorie ou un mode déjà utilisé ne se supprime pas : on l'archive.
 */
const { HttpError } = require("../../../../shared/http");
const { pool } = require("../db/pool");
const { audit } = require("../lib/audit");
const { config } = require("../config");
const { fiscalYearOf } = require("./fiscalYear");
const { listVehicleTypes } = require("./claims");

const KINDS = Object.freeze([
  { key: "recette", label: "Recette" },
  { key: "depense", label: "Dépense" },
  { key: "les_deux", label: "Recette ou dépense" },
]);
const KIND_KEYS = KINDS.map((k) => k.key);

const today = () => new Date().toISOString().slice(0, 10);

const getReferences = async () => {
  const [
    { rows: commissions },
    { rows: categories },
    { rows: methods },
    { rows: accounts },
    vehicleTypes,
    { rows: prestations },
  ] = await Promise.all([
    pool.query("SELECT id, key, label FROM commissions ORDER BY position"),
    pool.query(
      "SELECT id, commission_id, label, kind, archived, system_key FROM treasury_categories ORDER BY archived, lower(label)",
    ),
    pool.query("SELECT id, label, archived FROM payment_methods ORDER BY archived, id"),
    pool.query(`SELECT id, label, is_default, archived, opening_balance, to_char(opening_on, 'YYYY-MM-DD') AS opening_day
         FROM treasury_accounts ORDER BY archived, is_default DESC, id`),
    listVehicleTypes(),
    // Prestations auxquelles rattacher une écriture : les 18 derniers mois et celles à venir
    pool.query(
      `SELECT id, title, to_char(starts_at AT TIME ZONE '${config.timeZone}', 'YYYY-MM-DD') AS day, trip_km::float AS "tripKm" FROM events
        WHERE kind = 'prestation' AND starts_at > now() - interval '18 months' ORDER BY starts_at DESC`,
    ),
  ]);
  return {
    kinds: KINDS,
    commissions,
    categories: categories.map((c) => ({
      id: c.id,
      commissionId: c.commission_id,
      label: c.label,
      kind: c.kind,
      archived: c.archived,
      system: Boolean(c.system_key),
    })),
    paymentMethods: methods,
    accounts: accounts.map((a) => ({
      id: a.id,
      label: a.label,
      openingBalance: Number(a.opening_balance),
      openingOn: a.opening_day,
      isDefault: a.is_default,
      archived: a.archived,
    })),
    vehicleTypes,
    prestations,
    fiscalYear: { startMonth: config.fiscalYearStartMonth, current: fiscalYearOf(today()) },
  };
};

const failure = (duplicate) => (err) => {
  if (err.code === "23505") throw new HttpError(409, duplicate);
  if (err.code === "23503") throw new HttpError(400, "Commission inconnue");
  throw err;
};

const TABLES = {
  category: {
    table: "treasury_categories",
    columns: { commissionId: "commission_id", label: "label", kind: "kind", archived: "archived" },
    duplicate: (data) => `La catégorie « ${data.label} » existe déjà pour cette commission`,
  },
  method: {
    table: "payment_methods",
    columns: { label: "label", archived: "archived" },
    duplicate: (data) => `Le mode de paiement « ${data.label} » existe déjà`,
  },
  vehicle: {
    table: "vehicle_types",
    columns: { label: "label", ratePerKm: "rate_per_km", minPassengers: "min_passengers", archived: "archived" },
    duplicate: (data) => `Le véhicule « ${data.label} » existe déjà`,
  },
};

// Une catégorie utilisée par l'application (cotisations) se renomme, mais reste active et du même type
const assertEditable = async (type, id, data) => {
  if (type !== "category" || !id || !("archived" in data || "kind" in data)) return;
  const { rows } = await pool.query("SELECT system_key, kind FROM treasury_categories WHERE id = $1", [id]);
  const system = rows[0]?.system_key;
  if (system && (data.archived || ("kind" in data && data.kind !== rows[0].kind))) {
    throw new HttpError(409, "Cette catégorie est utilisée par l'application : elle se renomme, mais ne s'archive pas");
  }
};

// Ajoute (id null) ou modifie une catégorie, un mode de paiement ou un véhicule ; retourne le référentiel à jour
const saveReference = async (type, id, data, actor) => {
  await assertEditable(type, id, data);
  const { table, columns, duplicate } = TABLES[type];
  const keys = Object.keys(data);
  const values = keys.map((k) => data[k]);
  const query = id
    ? `UPDATE ${table} SET ${keys.map((k, i) => `${columns[k]} = $${i + 1}`).join(", ")} WHERE id = $${keys.length + 1} RETURNING id`
    : `INSERT INTO ${table} (${keys.map((k) => columns[k]).join(", ")}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING id`;
  const { rows } = await pool.query(query, id ? [...values, id] : values).catch(failure(duplicate(data)));
  if (!rows.length) throw new HttpError(404, "Élément introuvable");
  await audit(pool, {
    actorId: actor.id,
    action: `treasury.${type}.${id ? "update" : "create"}`,
    targetType: table,
    targetId: rows[0].id,
    details: data,
  });
  return getReferences();
};

module.exports = { KIND_KEYS, getReferences, saveReference };
