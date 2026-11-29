/**
 * Instruments : inventaire, attributions (avec historique) et instrument principal.
 *
 * Règles (garanties aussi par la base) :
 *  - un instrument a au plus UNE attribution en cours ;
 *  - un membre a au plus UN instrument principal en cours (il détermine son pupitre) ;
 *  - libérer un instrument clôt l'attribution (end_date) : l'historique est conservé ;
 *  - « dispo » / « attribué » n'est jamais stocké : c'est l'absence / la présence d'une attribution en cours.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { displayName } = require("../auth/permissions");
const { avatarUrl } = require("../lib/avatars");
const { audit } = require("../lib/audit");

const holderOf = (row) =>
  row.holder_id
    ? {
        id: row.holder_id,
        displayName: displayName({ nickname: row.holder_nickname, first_name: row.holder_first, last_name: row.holder_last }),
        avatarPath: avatarUrl(row.holder_avatar),
        nickname: row.holder_nickname,
        firstName: row.holder_first,
        lastName: row.holder_last,
        status: row.holder_status,
      }
    : null;

const toInstrument = (row) => ({
  id: row.id,
  code: row.code,
  pupitre: row.pupitre,
  isPersonal: row.is_personal,
  weightKg: row.weight_kg === null ? null : Number(row.weight_kg),
  hasSticker: row.has_sticker,
  hasLight: row.has_light,
  observation: row.observation,
  outOfService: row.out_of_service,
  status: row.holder_id ? "attribue" : "dispo",
  needsRepair: Boolean(row.open_repairs),
  openRepairs: Number(row.open_repairs || 0),
  assignment: row.assignment_id
    ? { id: row.assignment_id, isPrimary: row.is_primary, startDate: row.start_date, holder: holderOf(row) }
    : null,
});

const BASE_SELECT = `
  SELECT i.*, a.id AS assignment_id, a.is_primary, a.start_date,
         (SELECT COUNT(*) FROM repair_requests r WHERE r.instrument_id = i.id AND r.status <> 'resolu')::int AS open_repairs,
         u.id AS holder_id, u.first_name AS holder_first, u.last_name AS holder_last,
         u.nickname AS holder_nickname, u.avatar_path AS holder_avatar, u.status AS holder_status
    FROM instruments i
    LEFT JOIN instrument_assignments a ON a.instrument_id = i.id AND a.end_date IS NULL
    LEFT JOIN users u ON u.id = a.user_id`;

const listInstruments = async () => {
  const { rows } = await pool.query(`${BASE_SELECT} ORDER BY i.pupitre, i.is_personal, i.code`);
  return rows.map(toInstrument);
};

const getInstrument = async (id, db = pool) => {
  const { rows } = await db.query(`${BASE_SELECT} WHERE i.id = $1`, [id]);
  if (!rows.length) throw new HttpError(404, "Instrument introuvable");
  const instrument = toInstrument(rows[0]);

  // Historique complet des attributions (anciens membres compris, nom conservé après suppression)
  const { rows: history } = await db.query(
    `SELECT a.id, a.is_primary, a.start_date, a.end_date,
            u.id AS holder_id, u.first_name AS holder_first, u.last_name AS holder_last,
            u.nickname AS holder_nickname, u.avatar_path AS holder_avatar, u.status AS holder_status
       FROM instrument_assignments a JOIN users u ON u.id = a.user_id
      WHERE a.instrument_id = $1
      ORDER BY a.end_date IS NULL DESC, a.start_date DESC, a.id DESC`,
    [id]
  );
  instrument.history = history.map((h) => ({
    id: h.id,
    isPrimary: h.is_primary,
    startDate: h.start_date,
    endDate: h.end_date,
    holder: holderOf(h),
  }));
  return instrument;
};

// ------------------------------------------------------------------ Modifications
const FIELD_COLUMNS = {
  code: "code",
  pupitre: "pupitre",
  isPersonal: "is_personal",
  weightKg: "weight_kg",
  hasSticker: "has_sticker",
  hasLight: "has_light",
  observation: "observation",
  outOfService: "out_of_service",
};

const createInstrument = (data, actor) =>
  withTransaction(async (db) => {
    const cols = Object.keys(data).map((k) => FIELD_COLUMNS[k]);
    const values = Object.values(data);
    try {
      const { rows } = await db.query(
        `INSERT INTO instruments (${cols.join(", ")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING id`,
        values
      );
      await audit(db, { actorId: actor.id, action: "instrument.create", targetType: "instrument", targetId: rows[0].id, details: data });
      return getInstrument(rows[0].id, db);
    } catch (err) {
      if (err.code === "23505") throw new HttpError(409, `Le code ${data.code} existe déjà`);
      throw err;
    }
  });

const updateInstrument = (id, changes, actor) =>
  withTransaction(async (db) => {
    const before = await getInstrument(id, db);
    if (changes.outOfService && before.assignment) {
      throw new HttpError(409, "Libérez l'instrument avant de le retirer du parc");
    }
    const sets = Object.keys(changes).map((k, i) => `${FIELD_COLUMNS[k]} = $${i + 1}`);
    try {
      await db.query(
        `UPDATE instruments SET ${sets.join(", ")}, updated_at = now() WHERE id = $${sets.length + 1}`,
        [...Object.values(changes), id]
      );
    } catch (err) {
      if (err.code === "23505") throw new HttpError(409, `Le code ${changes.code} existe déjà`);
      throw err;
    }
    const diff = Object.fromEntries(
      Object.keys(changes).map((k) => [k, { avant: before[k] ?? null, apres: changes[k] }])
    );
    await audit(db, { actorId: actor.id, action: "instrument.update", targetType: "instrument", targetId: id, details: diff });
    return getInstrument(id, db);
  });

/**
 * Attribue un instrument à un membre actif.
 * - si l'instrument est déjà attribué : refus, sauf `replace` (l'attribution en cours est clôturée) ;
 * - si `isPrimary` : l'ancien instrument principal du membre reste attribué mais devient secondaire.
 */
const assignInstrument = (id, { userId, isPrimary, replace }, actor) =>
  withTransaction(async (db) => {
    const { rows: lock } = await db.query("SELECT id, out_of_service FROM instruments WHERE id = $1 FOR UPDATE", [id]);
    if (!lock.length) throw new HttpError(404, "Instrument introuvable");
    if (lock[0].out_of_service) throw new HttpError(409, "Instrument retiré du parc");

    const { rows: users } = await db.query("SELECT id, status FROM users WHERE id = $1", [userId]);
    if (!users.length || users[0].status !== "actif") throw new HttpError(400, "Membre introuvable ou inactif");

    const { rows: current } = await db.query(
      "SELECT id, user_id FROM instrument_assignments WHERE instrument_id = $1 AND end_date IS NULL",
      [id]
    );
    if (current.length) {
      if (current[0].user_id === userId) throw new HttpError(409, "Cet instrument est déjà attribué à ce membre");
      if (!replace) throw new HttpError(409, "Instrument déjà attribué : libérez-le ou confirmez le remplacement");
      await db.query("UPDATE instrument_assignments SET end_date = CURRENT_DATE WHERE id = $1", [current[0].id]);
    }

    if (isPrimary) {
      await db.query(
        "UPDATE instrument_assignments SET is_primary = false WHERE user_id = $1 AND end_date IS NULL AND is_primary",
        [userId]
      );
    }
    await db.query(
      "INSERT INTO instrument_assignments (instrument_id, user_id, is_primary) VALUES ($1, $2, $3)",
      [id, userId, Boolean(isPrimary)]
    );
    await audit(db, {
      actorId: actor.id,
      action: "instrument.assign",
      targetType: "instrument",
      targetId: id,
      details: { userId, isPrimary: Boolean(isPrimary), replacedUserId: current[0]?.user_id ?? null },
    });
    return getInstrument(id, db);
  });

// Libère un instrument : l'attribution en cours est clôturée (historique conservé)
const releaseInstrument = (id, actor) =>
  withTransaction(async (db) => {
    const { rows } = await db.query(
      "UPDATE instrument_assignments SET end_date = CURRENT_DATE WHERE instrument_id = $1 AND end_date IS NULL RETURNING user_id, is_primary",
      [id]
    );
    if (!rows.length) throw new HttpError(409, "Cet instrument n'est attribué à personne");
    await audit(db, {
      actorId: actor.id,
      action: "instrument.release",
      targetType: "instrument",
      targetId: id,
      details: { userId: rows[0].user_id, wasPrimary: rows[0].is_primary },
    });
    return getInstrument(id, db);
  });

// Fait de l'instrument (attribué) l'instrument principal de son détenteur
const setPrimary = (id, actor) =>
  withTransaction(async (db) => {
    const { rows } = await db.query(
      "SELECT id, user_id, is_primary FROM instrument_assignments WHERE instrument_id = $1 AND end_date IS NULL",
      [id]
    );
    if (!rows.length) throw new HttpError(409, "Cet instrument n'est attribué à personne");
    if (!rows[0].is_primary) {
      await db.query(
        "UPDATE instrument_assignments SET is_primary = false WHERE user_id = $1 AND end_date IS NULL AND is_primary",
        [rows[0].user_id]
      );
      await db.query("UPDATE instrument_assignments SET is_primary = true WHERE id = $1", [rows[0].id]);
      await audit(db, {
        actorId: actor.id,
        action: "instrument.set_primary",
        targetType: "instrument",
        targetId: id,
        details: { userId: rows[0].user_id },
      });
    }
    return getInstrument(id, db);
  });

module.exports = {
  listInstruments,
  getInstrument,
  createInstrument,
  updateInstrument,
  assignInstrument,
  releaseInstrument,
  setPrimary,
};
