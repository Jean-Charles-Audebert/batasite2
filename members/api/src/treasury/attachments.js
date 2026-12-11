/**
 * Justificatifs des écritures : plusieurs par écriture (facture, ticket, reçu…), 10 au plus.
 * Le contenu n'est lu que pour être servi ; les listes ne transportent que les métadonnées.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");

const MAX_PER_ENTRY = 10;

const toAttachment = (r) => ({ id: r.id, name: r.name, mime: r.mime, size: r.size });

// Métadonnées des justificatifs de plusieurs écritures : Map entryId -> [justificatifs]
const attachmentsOf = async (entryIds, db = pool) => {
  const map = new Map(entryIds.map((id) => [id, []]));
  if (!entryIds.length) return map;
  const { rows } = await db.query(
    "SELECT id, entry_id, name, mime, size FROM treasury_attachments WHERE entry_id = ANY($1) ORDER BY id",
    [entryIds],
  );
  for (const r of rows) map.get(r.entry_id).push(toAttachment(r));
  return map;
};

const addAttachment = (entryId, { name, mime, content }, actor) =>
  withTransaction(async (db) => {
    const { rows: entry } = await db.query("SELECT id FROM treasury_entries WHERE id = $1 FOR UPDATE", [entryId]);
    if (!entry.length) throw new HttpError(404, "Écriture introuvable");
    const { rows: count } = await db.query("SELECT count(*)::int AS n FROM treasury_attachments WHERE entry_id = $1", [entryId]);
    if (count[0].n >= MAX_PER_ENTRY) throw new HttpError(409, `${MAX_PER_ENTRY} justificatifs au plus par écriture`);
    const { rows } = await db.query(
      `INSERT INTO treasury_attachments (entry_id, name, mime, size, content, uploaded_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [entryId, name, mime, content.length, content, actor.id],
    );
    await audit(db, {
      actorId: actor.id,
      action: "treasury.attachment.add",
      targetType: "treasury_entry",
      targetId: entryId,
      details: { attachmentId: rows[0].id, name, size: content.length },
    });
  });

const getAttachment = async (entryId, id) => {
  const { rows } = await pool.query("SELECT name, mime, content FROM treasury_attachments WHERE id = $1 AND entry_id = $2", [
    id,
    entryId,
  ]);
  if (!rows.length) throw new HttpError(404, "Justificatif introuvable");
  return rows[0];
};

const removeAttachment = (entryId, id, actor) =>
  withTransaction(async (db) => {
    const { rows } = await db.query("DELETE FROM treasury_attachments WHERE id = $1 AND entry_id = $2 RETURNING name", [
      id,
      entryId,
    ]);
    if (!rows.length) throw new HttpError(404, "Justificatif introuvable");
    await audit(db, {
      actorId: actor.id,
      action: "treasury.attachment.remove",
      targetType: "treasury_entry",
      targetId: entryId,
      details: { attachmentId: id, name: rows[0].name },
    });
  });

module.exports = { attachmentsOf, addAttachment, getAttachment, removeAttachment };
