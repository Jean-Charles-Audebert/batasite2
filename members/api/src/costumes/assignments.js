/**
 * Attributions de costumes : on « habille » un membre pour la saison en cours avec les pièces d'une collection,
 * dans les tailles proposées d'après son profil ; une pièce rendue revient dans le stock disponible.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { displayName } = require("../auth/permissions");
const { audit } = require("../lib/audit");
const { normalizeSize } = require("../lib/sizes");
const { notify, flushOutboxLater } = require("../notifications/service");
const { getCollection } = require("./collections");
const { availableOf } = require("./usage");

// Taille du profil utilisée pour chaque partie du costume (les accessoires n'en ont pas)
const PROFILE_SIZE = { haut: "topSize", bas: "bottomSize" };

const activeMember = async (userId, db) => {
  const { rows } = await db.query(
    "SELECT id, first_name, last_name, nickname, status, costume_top_size, costume_bottom_size FROM users WHERE id = $1",
    [userId],
  );
  if (!rows.length || rows[0].status !== "actif") throw new HttpError(400, "Membre introuvable ou inactif");
  const u = rows[0];
  return { id: u.id, displayName: displayName(u), topSize: u.costume_top_size, bottomSize: u.costume_bottom_size };
};

const currentSeason = async (db) => {
  const { rows } = await db.query("SELECT id, label FROM seasons WHERE is_current");
  if (!rows.length) throw new HttpError(409, "Aucune saison en cours");
  return rows[0];
};

/**
 * Proposition pour habiller un membre avec une collection (et une variante) : pour chaque pièce,
 * la taille de son profil si elle est disponible, sinon rien (à choisir) ; pièces qu'il a déjà signalées.
 */
const suggest = async (collectionId, userId, variant) => {
  const member = await activeMember(userId, pool);
  const collection = await getCollection(collectionId);
  const { rows: owned } = await pool.query(
    "SELECT piece_id, size FROM costume_assignments WHERE user_id = $1 AND returned_on IS NULL",
    [userId],
  );
  const pieces = collection.pieces
    .filter((p) => !p.variant || p.variant === variant)
    .map((p) => {
      const wanted = member[PROFILE_SIZE[p.part]];
      // Taille du profil si disponible ; une pièce en taille unique se propose d'elle-même
      const match = wanted
        ? p.stock.find((s) => s.size === normalizeSize(wanted) && s.available > 0)
        : p.stock.length === 1 && p.stock[0].available > 0 && p.stock[0];
      const has = owned.find((o) => o.piece_id === p.id);
      return { ...p, suggestedSize: match ? match.size : null, currentSize: has ? has.size : null };
    });
  return { member, pieces };
};

/**
 * Attribue des pièces d'une collection à un membre pour la saison en cours : [{ pieceId, size }].
 * Refus si une taille n'est plus disponible ou si le membre a déjà la pièce.
 */
const assign = (collectionId, userId, items, actor) =>
  withTransaction(async (db) => {
    const member = await activeMember(userId, db);
    const season = await currentSeason(db);
    const { rows: pieces } = await db.query(
      "SELECT p.id, p.name, p.collection_id, c.name AS collection, c.retired FROM costume_pieces p JOIN costume_collections c ON c.id = p.collection_id WHERE p.id = ANY($1) FOR UPDATE OF p",
      [items.map((i) => i.pieceId)],
    );
    const created = [];
    for (const item of items) {
      const piece = pieces.find((p) => p.id === item.pieceId);
      if (!piece || piece.collection_id !== collectionId) throw new HttpError(404, "Pièce introuvable dans cette collection");
      if (piece.retired) throw new HttpError(409, `La collection « ${piece.collection} » est retirée`);
      const size = normalizeSize(item.size);
      if ((await availableOf(db, piece.id, size)) <= 0) {
        throw new HttpError(409, `Plus de « ${piece.name} » disponible en taille ${size}`);
      }
      const { rows: inserted } = await db
        .query("INSERT INTO costume_assignments (piece_id, size, user_id, season_id) VALUES ($1, $2, $3, $4) RETURNING id", [
          piece.id,
          size,
          member.id,
          season.id,
        ])
        .catch((err) => {
          if (err.code === "23505")
            throw new HttpError(409, `${member.displayName} a déjà « ${piece.name} » : rendez-le d'abord`);
          throw err;
        });
      created.push({ id: inserted[0].id, piece: piece.name, size });
    }
    await audit(db, {
      actorId: actor.id,
      action: "costume.assign",
      targetType: "user",
      targetId: member.id,
      details: { season: season.label, pieces: created },
    });
    await notify(db, [{ id: member.id }], {
      type: "costume.assign",
      title: `Costume ${pieces[0].collection} pour la saison ${season.label}`,
      body: created.map((c) => `${c.piece} (${c.size})`).join(", "),
      link: `/costumes/${collectionId}`,
    });
    flushOutboxLater();
    return created;
  });

// Retour d'une pièce : l'attribution est close à la date du jour (historique conservé)
const giveBack = (assignmentId, actor) =>
  withTransaction(async (db) => {
    const { rows } = await db.query(
      "UPDATE costume_assignments SET returned_on = CURRENT_DATE WHERE id = $1 AND returned_on IS NULL RETURNING user_id, piece_id, size",
      [assignmentId],
    );
    if (!rows.length) throw new HttpError(409, "Attribution introuvable ou déjà rendue");
    await audit(db, {
      actorId: actor.id,
      action: "costume.return",
      targetType: "user",
      targetId: rows[0].user_id,
      details: rows[0],
    });
  });

// Attributions en cours (pas encore rendues, saisons passées comprises), filtrées par collection ou par membre
const listActive = async ({ collectionId = null, userId = null } = {}) => {
  const { rows } = await pool.query(
    `SELECT a.id, a.size, a.assigned_on, s.label AS season, s.is_current,
            p.id AS piece_id, p.name AS piece, p.part, p.variant, c.id AS collection_id, c.name AS collection,
            u.id AS user_id, u.first_name, u.last_name, u.nickname
       FROM costume_assignments a
       JOIN costume_pieces p ON p.id = a.piece_id
       JOIN costume_collections c ON c.id = p.collection_id
       JOIN seasons s ON s.id = a.season_id
       JOIN users u ON u.id = a.user_id
      WHERE a.returned_on IS NULL AND ($1::int IS NULL OR c.id = $1) AND ($2::int IS NULL OR u.id = $2)
      ORDER BY lower(coalesce(u.nickname, u.first_name)), c.name, p.name`,
    [collectionId, userId],
  );
  return rows.map((r) => ({
    id: r.id,
    size: r.size,
    assignedOn: r.assigned_on,
    season: r.season,
    pastSeason: !r.is_current,
    piece: { id: r.piece_id, name: r.piece, part: r.part, variant: r.variant },
    collection: { id: r.collection_id, name: r.collection },
    member: { id: r.user_id, displayName: displayName(r) },
  }));
};

// Membres actifs sans aucune pièce attribuée pour la saison en cours
const membersWithout = async () => {
  const { rows } = await pool.query(
    `SELECT u.id, u.first_name, u.last_name, u.nickname FROM users u
      WHERE u.status = 'actif' AND NOT EXISTS (
        SELECT 1 FROM costume_assignments a JOIN seasons s ON s.id = a.season_id AND s.is_current
         WHERE a.user_id = u.id AND a.returned_on IS NULL)
      ORDER BY lower(coalesce(u.nickname, u.first_name))`,
  );
  return rows.map((r) => ({ id: r.id, displayName: displayName(r) }));
};

module.exports = { suggest, assign, giveBack, listActive, membersWithout };
