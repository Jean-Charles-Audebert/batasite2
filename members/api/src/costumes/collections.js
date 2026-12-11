/**
 * Costumes : collections (une tenue complète, avec photo), leurs pièces par variante, et le stock par taille.
 * Une collection déjà portée ne se supprime pas : on la retire (elle reste dans l'historique).
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");
const { avatarUrl, saveAvatar, removeAvatar } = require("../lib/avatars");
const { compareSizes, normalizeSize } = require("../lib/sizes");
const { outCounts } = require("./usage");

const PARTS = Object.freeze([
  { key: "haut", label: "Haut" },
  { key: "bas", label: "Bas" },
  { key: "accessoire", label: "Accessoire" },
]);
const PART_KEYS = PARTS.map((p) => p.key);

const toCollection = (row) => ({
  id: row.id,
  name: row.name,
  description: row.description,
  photoUrl: avatarUrl(row.photo_path),
  retired: row.retired,
});

// Variantes d'une liste de pièces, dans l'ordre alphabétique (null = pour tous, non listé)
const variantsOf = (pieces) =>
  [...new Set(pieces.map((p) => p.variant).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));

const loadPieces = async (collectionIds, db = pool) => {
  const { rows } = await db.query(
    `SELECT p.id, p.collection_id, p.name, p.part, p.variant,
            COALESCE(json_agg(json_build_object('size', s.size, 'quantity', s.quantity)) FILTER (WHERE s.size IS NOT NULL), '[]') AS stock
       FROM costume_pieces p LEFT JOIN costume_stock s ON s.piece_id = p.id
      WHERE p.collection_id = ANY($1)
      GROUP BY p.id
      ORDER BY p.variant NULLS FIRST, array_position($2::text[], p.part), p.name`,
    [collectionIds, PART_KEYS],
  );
  const out = await outCounts(
    rows.map((r) => r.id),
    db,
  );
  return rows.map((r) => {
    // Tailles en stock, plus celles encore sorties alors qu'elles n'y sont plus
    const sizes = new Map(r.stock.map((s) => [s.size, s.quantity]));
    for (const size of out.get(r.id)?.keys() || []) if (!sizes.has(size)) sizes.set(size, 0);
    const stock = [...sizes]
      .map(([size, quantity]) => {
        const taken = out.get(r.id)?.get(size) || 0;
        return { size, quantity, out: taken, available: Math.max(0, quantity - taken) };
      })
      .sort((a, b) => compareSizes(a.size, b.size));
    const sum = (key) => stock.reduce((total, s) => total + s[key], 0);
    return {
      id: r.id,
      collectionId: r.collection_id,
      name: r.name,
      part: r.part,
      variant: r.variant,
      stock,
      total: sum("quantity"),
      out: sum("out"),
      available: sum("available"),
    };
  });
};

const listCollections = async () => {
  const { rows } = await pool.query("SELECT * FROM costume_collections ORDER BY retired, name");
  const pieces = await loadPieces(rows.map((r) => r.id));
  return rows.map((row) => {
    const own = pieces.filter((p) => p.collectionId === row.id);
    return {
      ...toCollection(row),
      variants: variantsOf(own),
      pieceCount: own.length,
      total: own.reduce((s, p) => s + p.total, 0),
      available: own.reduce((s, p) => s + p.available, 0),
    };
  });
};

const getCollection = async (id, db = pool) => {
  const { rows } = await db.query("SELECT * FROM costume_collections WHERE id = $1", [id]);
  if (!rows.length) throw new HttpError(404, "Collection introuvable");
  const pieces = await loadPieces([id], db);
  return { ...toCollection(rows[0]), variants: variantsOf(pieces), pieces };
};

// Erreurs d'unicité de la base -> message clair
const uniqueOr = (message) => (err) => {
  if (err.code === "23505") throw new HttpError(409, message);
  throw err;
};

// ------------------------------------------------------------------ Collections
const createCollection = (data, actor) =>
  withTransaction(async (db) => {
    const { rows } = await db
      .query("INSERT INTO costume_collections (name, description) VALUES ($1, $2) RETURNING id", [data.name, data.description])
      .catch(uniqueOr(`La collection « ${data.name} » existe déjà`));
    await audit(db, {
      actorId: actor.id,
      action: "costume.collection.create",
      targetType: "costume_collection",
      targetId: rows[0].id,
      details: data,
    });
    return getCollection(rows[0].id, db);
  });

const COLLECTION_COLUMNS = { name: "name", description: "description", retired: "retired" };

const updateCollection = (id, changes, actor) =>
  withTransaction(async (db) => {
    await getCollection(id, db);
    const keys = Object.keys(changes);
    const sets = keys.map((k, i) => `${COLLECTION_COLUMNS[k]} = $${i + 1}`);
    await db
      .query(`UPDATE costume_collections SET ${sets.join(", ")}, updated_at = now() WHERE id = $${keys.length + 1}`, [
        ...Object.values(changes),
        id,
      ])
      .catch(uniqueOr(`La collection « ${changes.name} » existe déjà`));
    await audit(db, {
      actorId: actor.id,
      action: "costume.collection.update",
      targetType: "costume_collection",
      targetId: id,
      details: changes,
    });
    return getCollection(id, db);
  });

const deleteCollection = (id, actor) =>
  withTransaction(async (db) => {
    const { rows } = await db
      .query("DELETE FROM costume_collections WHERE id = $1 RETURNING name, photo_path", [id])
      .catch((err) => {
        if (err.code === "23503")
          throw new HttpError(409, "Cette collection a déjà été portée : retirez-la plutôt que de la supprimer");
        throw err;
      });
    if (!rows.length) throw new HttpError(404, "Collection introuvable");
    await audit(db, {
      actorId: actor.id,
      action: "costume.collection.delete",
      targetType: "costume_collection",
      targetId: id,
      details: { name: rows[0].name },
    });
    await removeAvatar(rows[0].photo_path);
  });

// Photo : remplacée (ou retirée avec buffer null), l'ancien fichier est supprimé
const setPhoto = async (id, buffer, actor) => {
  const file = buffer ? await saveAvatar(buffer) : null;
  const { rows } = await pool.query(
    "UPDATE costume_collections SET photo_path = $1, updated_at = now() WHERE id = $2 RETURNING (SELECT photo_path FROM costume_collections WHERE id = $2) AS old",
    [file, id],
  );
  if (!rows.length) {
    await removeAvatar(file);
    throw new HttpError(404, "Collection introuvable");
  }
  await removeAvatar(rows[0].old);
  await audit(pool, {
    actorId: actor.id,
    action: "costume.collection.photo",
    targetType: "costume_collection",
    targetId: id,
    details: { photo: Boolean(file) },
  });
  return getCollection(id);
};

// ------------------------------------------------------------------ Pièces et stock
const pieceCollection = async (pieceId, db) => {
  const { rows } = await db.query("SELECT collection_id FROM costume_pieces WHERE id = $1", [pieceId]);
  if (!rows.length) throw new HttpError(404, "Pièce introuvable");
  return rows[0].collection_id;
};

const pieceExists = (data) =>
  `La pièce « ${data.name}${data.variant ? ` (${data.variant})` : ""} » existe déjà dans cette collection`;

const addPiece = (collectionId, data, actor) =>
  withTransaction(async (db) => {
    await getCollection(collectionId, db);
    const { rows } = await db
      .query("INSERT INTO costume_pieces (collection_id, name, part, variant) VALUES ($1, $2, $3, $4) RETURNING id", [
        collectionId,
        data.name,
        data.part,
        data.variant,
      ])
      .catch(uniqueOr(pieceExists(data)));
    await audit(db, {
      actorId: actor.id,
      action: "costume.piece.create",
      targetType: "costume_piece",
      targetId: rows[0].id,
      details: data,
    });
    return getCollection(collectionId, db);
  });

const updatePiece = (pieceId, changes, actor) =>
  withTransaction(async (db) => {
    const collectionId = await pieceCollection(pieceId, db);
    const keys = Object.keys(changes);
    await db
      .query(`UPDATE costume_pieces SET ${keys.map((k, i) => `${k} = $${i + 1}`).join(", ")} WHERE id = $${keys.length + 1}`, [
        ...Object.values(changes),
        pieceId,
      ])
      .catch(uniqueOr("Une pièce de ce nom existe déjà pour cette variante"));
    await audit(db, {
      actorId: actor.id,
      action: "costume.piece.update",
      targetType: "costume_piece",
      targetId: pieceId,
      details: changes,
    });
    return getCollection(collectionId, db);
  });

const deletePiece = (pieceId, actor) =>
  withTransaction(async (db) => {
    const collectionId = await pieceCollection(pieceId, db);
    await db.query("DELETE FROM costume_pieces WHERE id = $1", [pieceId]).catch((err) => {
      if (err.code === "23503")
        throw new HttpError(409, "Cette pièce a déjà été portée ou prêtée : elle ne peut plus être supprimée");
      throw err;
    });
    await audit(db, {
      actorId: actor.id,
      action: "costume.piece.delete",
      targetType: "costume_piece",
      targetId: pieceId,
      details: {},
    });
    return getCollection(collectionId, db);
  });

// Remplace tout le stock d'une pièce : [{ size, quantity }] ; une quantité nulle retire la taille
const setStock = (pieceId, sizes, actor) =>
  withTransaction(async (db) => {
    const collectionId = await pieceCollection(pieceId, db);
    const merged = new Map();
    for (const { size, quantity } of sizes) {
      const key = normalizeSize(size);
      merged.set(key, (merged.get(key) || 0) + quantity);
    }
    await db.query("DELETE FROM costume_stock WHERE piece_id = $1", [pieceId]);
    for (const [size, quantity] of merged) {
      if (quantity > 0)
        await db.query("INSERT INTO costume_stock (piece_id, size, quantity) VALUES ($1, $2, $3)", [pieceId, size, quantity]);
    }
    await audit(db, {
      actorId: actor.id,
      action: "costume.stock",
      targetType: "costume_piece",
      targetId: pieceId,
      details: Object.fromEntries(merged),
    });
    return getCollection(collectionId, db);
  });

module.exports = {
  PARTS,
  PART_KEYS,
  listCollections,
  getCollection,
  createCollection,
  updateCollection,
  deleteCollection,
  setPhoto,
  addPiece,
  updatePiece,
  deletePiece,
  setStock,
};
