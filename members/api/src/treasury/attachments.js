/**
 * Justificatifs (facture, ticket, reçu…) d'une écriture ou d'une demande de défraiement, 10 au plus chacune.
 * Le contenu n'est lu que pour être servi ; les listes ne transportent que les métadonnées.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");

const MAX_PER_OWNER = 10;

// À quoi un justificatif est rattaché
const OWNERS = {
  entry: { column: "entry_id", table: "treasury_entries", missing: "Écriture introuvable", target: "treasury_entry" },
  claim: { column: "claim_id", table: "expense_claims", missing: "Demande introuvable", target: "expense_claim" },
};

const toAttachment = (r) => ({ id: r.id, name: r.name, mime: r.mime, size: r.size });

// Métadonnées des justificatifs de plusieurs écritures (ou demandes) : Map id -> [justificatifs]
const attachmentsOf = async (ids, db = pool, owner = "entry") => {
  const { column } = OWNERS[owner];
  const map = new Map(ids.map((id) => [id, []]));
  if (!ids.length) return map;
  const { rows } = await db.query(
    `SELECT id, ${column} AS owner_id, name, mime, size FROM treasury_attachments WHERE ${column} = ANY($1) ORDER BY id`,
    [ids],
  );
  for (const r of rows) map.get(r.owner_id).push(toAttachment(r));
  return map;
};

const addAttachment = (ownerId, { name, mime, content }, actor, owner = "entry") =>
  withTransaction(async (db) => {
    const { column, table, missing, target } = OWNERS[owner];
    const { rows: found } = await db.query(`SELECT id FROM ${table} WHERE id = $1 FOR UPDATE`, [ownerId]);
    if (!found.length) throw new HttpError(404, missing);
    const { rows: count } = await db.query(`SELECT count(*)::int AS n FROM treasury_attachments WHERE ${column} = $1`, [ownerId]);
    if (count[0].n >= MAX_PER_OWNER) throw new HttpError(409, `${MAX_PER_OWNER} justificatifs au plus`);
    const { rows } = await db.query(
      `INSERT INTO treasury_attachments (${column}, name, mime, size, content, uploaded_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [ownerId, name, mime, content.length, content, actor.id],
    );
    await audit(db, {
      actorId: actor.id,
      action: "treasury.attachment.add",
      targetType: target,
      targetId: ownerId,
      details: { attachmentId: rows[0].id, name, size: content.length },
    });
  });

const getAttachment = async (ownerId, id, owner = "entry") => {
  const { rows } = await pool.query(
    `SELECT name, mime, content FROM treasury_attachments WHERE id = $1 AND ${OWNERS[owner].column} = $2`,
    [id, ownerId],
  );
  if (!rows.length) throw new HttpError(404, "Justificatif introuvable");
  return rows[0];
};

const removeAttachment = (ownerId, id, actor, owner = "entry") =>
  withTransaction(async (db) => {
    const { column, target } = OWNERS[owner];
    const { rows } = await db.query(`DELETE FROM treasury_attachments WHERE id = $1 AND ${column} = $2 RETURNING name`, [
      id,
      ownerId,
    ]);
    if (!rows.length) throw new HttpError(404, "Justificatif introuvable");
    await audit(db, {
      actorId: actor.id,
      action: "treasury.attachment.remove",
      targetType: target,
      targetId: ownerId,
      details: { attachmentId: id, name: rows[0].name },
    });
  });

// Envoi d'un justificatif : en ligne, sous son nom d'origine
const sendAttachment = (res, file) => {
  res.set({
    "Content-Type": file.mime,
    "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    "Cache-Control": "private, max-age=3600",
  });
  res.send(file.content);
};

module.exports = { attachmentsOf, addAttachment, getAttachment, removeAttachment, sendAttachment };
