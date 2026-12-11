/**
 * Virements internes entre deux comptes de l'association : ni recette ni dépense, seulement un déplacement d'argent.
 * La date doit suivre l'ouverture des deux comptes (sinon le mouvement serait déjà compté dans leur solde d'ouverture).
 */
const { HttpError } = require("../../../../shared/http");
const { withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");

const createTransfer = ({ fromAccountId, toAccountId, amount, day, label }, actor) =>
  withTransaction(async (db) => {
    if (fromAccountId === toAccountId) throw new HttpError(400, "Choisissez deux comptes différents");
    const { rows } = await db.query(
      "SELECT id, label, archived, to_char(opening_on, 'YYYY-MM-DD') AS opening_day FROM treasury_accounts WHERE id = ANY($1)",
      [[fromAccountId, toAccountId]],
    );
    if (rows.length !== 2 || rows.some((a) => a.archived)) throw new HttpError(400, "Compte inconnu ou archivé");
    const late = rows.find((a) => day < a.opening_day);
    if (late) throw new HttpError(400, `Le compte « ${late.label} » n'est suivi qu'à partir du ${late.opening_day}`);
    const { rows: created } = await db.query(
      `INSERT INTO treasury_transfers (from_account_id, to_account_id, amount, day, label, created_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [fromAccountId, toAccountId, amount, day, label || "Virement interne", actor.id],
    );
    await audit(db, {
      actorId: actor.id,
      action: "treasury.transfer.create",
      targetType: "treasury_transfer",
      targetId: created[0].id,
      details: { fromAccountId, toAccountId, amount, day, label },
    });
  });

const deleteTransfer = (id, actor) =>
  withTransaction(async (db) => {
    const { rows } = await db.query("DELETE FROM treasury_transfers WHERE id = $1 RETURNING amount, day, label", [id]);
    if (!rows.length) throw new HttpError(404, "Virement introuvable");
    await audit(db, {
      actorId: actor.id,
      action: "treasury.transfer.delete",
      targetType: "treasury_transfer",
      targetId: id,
      details: rows[0],
    });
  });

module.exports = { createTransfer, deleteTransfer };
