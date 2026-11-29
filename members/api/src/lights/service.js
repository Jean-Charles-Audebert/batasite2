/**
 * Matériel lumière : stock, prêts (avec historique) et kits.
 *
 * Kit selon le pupitre de l'instrument :
 *  - Basse 1 / Basse 2 : une batterie et son câble (batterie > module, qui alimente directement les LED) ;
 *  - autres pupitres : une batterie, un module de commande, un câble batterie > module, un câble module > LED.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { displayName } = require("../auth/permissions");
const { avatarUrl } = require("../lib/avatars");
const { audit } = require("../lib/audit");

const TYPES = Object.freeze([
  { key: "batterie", label: "Batterie", prefix: "BAT" },
  { key: "module_commande", label: "Module de commande", prefix: "MOD" },
  { key: "cable_batterie_module", label: "Câble batterie > module", prefix: "CBM" },
  { key: "cable_module_led", label: "Câble module > LED", prefix: "CML" },
]);
const TYPE_KEYS = TYPES.map((t) => t.key);

const kitFor = (pupitre) =>
  pupitre === "basse1" || pupitre === "basse2"
    ? ["batterie", "cable_batterie_module"]
    : ["batterie", "module_commande", "cable_batterie_module", "cable_module_led"];

const borrower = (row) =>
  row.user_id
    ? {
        id: row.user_id,
        displayName: displayName({ nickname: row.nickname, first_name: row.first_name, last_name: row.last_name }),
        firstName: row.first_name,
        lastName: row.last_name,
        nickname: row.nickname,
        avatarPath: avatarUrl(row.avatar_path),
        status: row.user_status,
      }
    : null;

const SELECT = `
  SELECT e.*, l.id AS loan_id, l.start_date, l.instrument_id, i.code AS instrument_code,
         u.id AS user_id, u.first_name, u.last_name, u.nickname, u.avatar_path, u.status AS user_status
    FROM light_equipment e
    LEFT JOIN light_loans l ON l.equipment_id = e.id AND l.end_date IS NULL
    LEFT JOIN users u ON u.id = l.user_id
    LEFT JOIN instruments i ON i.id = l.instrument_id`;

const toEquipment = (row) => ({
  id: row.id,
  code: row.code,
  type: row.type,
  observation: row.observation,
  outOfService: row.out_of_service,
  status: row.out_of_service ? "hs" : row.loan_id ? "prete" : "en_stock",
  loan: row.loan_id
    ? {
        id: row.loan_id,
        startDate: row.start_date,
        borrower: borrower(row),
        instrument: row.instrument_id ? { id: row.instrument_id, code: row.instrument_code } : null,
      }
    : null,
});

const listEquipment = async () => {
  const { rows } = await pool.query(`${SELECT} ORDER BY e.type, e.code`);
  return rows.map(toEquipment);
};

const getEquipment = async (id, db = pool) => {
  const { rows } = await db.query(`${SELECT} WHERE e.id = $1`, [id]);
  if (!rows.length) throw new HttpError(404, "Équipement introuvable");
  const equipment = toEquipment(rows[0]);
  const { rows: history } = await db.query(
    `SELECT l.id, l.start_date, l.end_date, i.code AS instrument_code,
            u.id AS user_id, u.first_name, u.last_name, u.nickname, u.avatar_path, u.status AS user_status
       FROM light_loans l JOIN users u ON u.id = l.user_id
       LEFT JOIN instruments i ON i.id = l.instrument_id
      WHERE l.equipment_id = $1
      ORDER BY l.end_date IS NULL DESC, l.start_date DESC, l.id DESC`,
    [id]
  );
  equipment.history = history.map((h) => ({
    id: h.id,
    startDate: h.start_date,
    endDate: h.end_date,
    instrumentCode: h.instrument_code,
    borrower: borrower(h),
  }));
  return equipment;
};

// Prêts en cours d'un membre (pour son profil)
const loansOf = async (userId) => {
  const { rows } = await pool.query(`${SELECT} WHERE l.user_id = $1 ORDER BY e.type, e.code`, [userId]);
  return rows.map(toEquipment);
};

const FIELD_COLUMNS = { code: "code", type: "type", observation: "observation", outOfService: "out_of_service" };

const createEquipment = (data, actor) =>
  withTransaction(async (db) => {
    const cols = Object.keys(data).map((k) => FIELD_COLUMNS[k]);
    try {
      const { rows } = await db.query(
        `INSERT INTO light_equipment (${cols.join(", ")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING id`,
        Object.values(data)
      );
      await audit(db, { actorId: actor.id, action: "light.create", targetType: "light", targetId: rows[0].id, details: data });
      return getEquipment(rows[0].id, db);
    } catch (err) {
      if (err.code === "23505") throw new HttpError(409, `Le code ${data.code} existe déjà`);
      throw err;
    }
  });

const updateEquipment = (id, changes, actor) =>
  withTransaction(async (db) => {
    const before = await getEquipment(id, db);
    if (changes.outOfService && before.loan) throw new HttpError(409, "Récupérez l'équipement avant de le mettre hors service");
    const sets = Object.keys(changes).map((k, i) => `${FIELD_COLUMNS[k]} = $${i + 1}`);
    try {
      await db.query(`UPDATE light_equipment SET ${sets.join(", ")}, updated_at = now() WHERE id = $${sets.length + 1}`, [
        ...Object.values(changes),
        id,
      ]);
    } catch (err) {
      if (err.code === "23505") throw new HttpError(409, `Le code ${changes.code} existe déjà`);
      throw err;
    }
    await audit(db, { actorId: actor.id, action: "light.update", targetType: "light", targetId: id, details: changes });
    return getEquipment(id, db);
  });

const checkBorrower = async (db, userId, instrumentId) => {
  const { rows } = await db.query("SELECT status FROM users WHERE id = $1", [userId]);
  if (!rows.length || rows[0].status !== "actif") throw new HttpError(400, "Membre introuvable ou inactif");
  if (instrumentId) {
    const { rows: inst } = await db.query("SELECT id FROM instruments WHERE id = $1", [instrumentId]);
    if (!inst.length) throw new HttpError(400, "Instrument introuvable");
  }
};

// Prête un ou plusieurs équipements (en stock) à un membre, en une fois
const lend = (equipmentIds, { userId, instrumentId }, actor) =>
  withTransaction(async (db) => {
    await checkBorrower(db, userId, instrumentId);
    const ids = [...new Set(equipmentIds)];
    const { rows } = await db.query(
      `SELECT e.id, e.code, e.out_of_service,
              EXISTS (SELECT 1 FROM light_loans l WHERE l.equipment_id = e.id AND l.end_date IS NULL) AS lent
         FROM light_equipment e WHERE e.id = ANY($1) FOR UPDATE`,
      [ids]
    );
    if (rows.length !== ids.length) throw new HttpError(404, "Équipement introuvable");
    const unavailable = rows.filter((r) => r.lent || r.out_of_service).map((r) => r.code);
    if (unavailable.length) throw new HttpError(409, `Déjà prêté ou hors service : ${unavailable.join(", ")}`);
    for (const id of ids) {
      await db.query("INSERT INTO light_loans (equipment_id, user_id, instrument_id) VALUES ($1, $2, $3)", [
        id,
        userId,
        instrumentId || null,
      ]);
      await audit(db, { actorId: actor.id, action: "light.lend", targetType: "light", targetId: id, details: { userId, instrumentId } });
    }
    return Promise.all(ids.map((id) => getEquipment(id, db)));
  });

// Prête un kit complet adapté au pupitre de l'instrument : le premier équipement en stock de chaque type
const lendKit = (instrumentId, userId, actor) =>
  withTransaction(async (db) => {
    const { rows } = await db.query("SELECT pupitre, has_light FROM instruments WHERE id = $1", [instrumentId]);
    if (!rows.length) throw new HttpError(404, "Instrument introuvable");
    const ids = [];
    const missing = [];
    for (const type of kitFor(rows[0].pupitre)) {
      const { rows: free } = await db.query(
        `SELECT e.id FROM light_equipment e
          WHERE e.type = $1 AND NOT e.out_of_service
            AND NOT EXISTS (SELECT 1 FROM light_loans l WHERE l.equipment_id = e.id AND l.end_date IS NULL)
          ORDER BY e.code LIMIT 1`,
        [type]
      );
      if (free.length) ids.push(free[0].id);
      else missing.push(TYPES.find((t) => t.key === type).label);
    }
    if (missing.length) throw new HttpError(409, `Plus en stock : ${missing.join(", ")}`);
    return ids;
  }).then((ids) => lend(ids, { userId, instrumentId }, actor));

// Retour d'un équipement : le prêt est clôturé (historique conservé)
const giveBack = (id, actor) =>
  withTransaction(async (db) => {
    const { rows } = await db.query(
      "UPDATE light_loans SET end_date = CURRENT_DATE WHERE equipment_id = $1 AND end_date IS NULL RETURNING user_id",
      [id]
    );
    if (!rows.length) throw new HttpError(409, "Cet équipement n'est pas prêté");
    await audit(db, { actorId: actor.id, action: "light.return", targetType: "light", targetId: id, details: { userId: rows[0].user_id } });
    return getEquipment(id, db);
  });

module.exports = {
  TYPES,
  TYPE_KEYS,
  kitFor,
  listEquipment,
  getEquipment,
  loansOf,
  createEquipment,
  updateEquipment,
  lend,
  lendKit,
  giveBack,
};
