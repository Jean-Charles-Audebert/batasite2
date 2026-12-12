/**
 * Attributions de costumes : chaque membre reçoit pour la saison les pièces de la dotation de son pupitre et de sa
 * coupe, dans les tailles de son profil. On habille un membre (tailles ajustables) ou tout un pupitre d'un coup ;
 * une pièce rendue revient dans le stock disponible.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { displayName } = require("../auth/permissions");
const { audit } = require("../lib/audit");
const { normalizeSize } = require("../lib/sizes");
const { pupitreLabel } = require("../lib/pupitres");
const { notify, flushOutboxLater } = require("../notifications/service");
const { MEMBER_PUPITRE, SLOTS, getSeason, outfitOf } = require("./outfits");
const { availableOf } = require("./usage");

// Taille du profil utilisée pour chaque partie du costume (une pièce unique se porte à la taille du haut)
const PROFILE_SIZE = { haut: "topSize", bas: "bottomSize", unique: "topSize" };

const activeMember = async (userId, db) => {
  const { rows } = await db.query(
    "SELECT id, first_name, last_name, nickname, status, costume_top_size, costume_bottom_size FROM users WHERE id = $1",
    [userId],
  );
  if (!rows.length || rows[0].status !== "actif") throw new HttpError(400, "Membre introuvable ou inactif");
  const u = rows[0];
  return { id: u.id, displayName: displayName(u), topSize: u.costume_top_size, bottomSize: u.costume_bottom_size };
};

// Pourquoi un membre n'a pas de dotation cette saison
const missingReason = (outfit) =>
  !outfit.cut
    ? "Coupe (femme ou homme) non renseignée sur son profil"
    : !outfit.pupitre
      ? "Pas de pupitre (aucun instrument principal)"
      : !outfit.defined
        ? `Pas encore de dotation pour ${pupitreLabel(outfit.pupitre)} (${outfit.cut === "femme" ? "femmes" : "hommes"})`
        : null;

/**
 * Proposition pour habiller un membre avec la dotation de la saison en cours : pour chaque pièce, la taille de son
 * profil si elle est disponible (une pièce en taille unique se propose d'elle-même) et la taille qu'il porte déjà.
 */
const suggest = async (userId, db = pool) => {
  const member = await activeMember(userId, db);
  const season = await getSeason(null, db);
  const outfit = await outfitOf(userId, season.id, db);
  const { rows: owned } = await db.query(
    "SELECT piece_id, size FROM costume_assignments WHERE user_id = $1 AND returned_on IS NULL",
    [userId],
  );
  const pieces = SLOTS.map((slot) => outfit[slot.key])
    .filter(Boolean)
    .map((p) => {
      const wanted = member[PROFILE_SIZE[p.part]];
      const match = wanted
        ? p.stock.find((s) => s.size === normalizeSize(wanted) && s.available > 0)
        : p.stock.length === 1 && p.stock[0].available > 0 && p.stock[0];
      const has = owned.find((o) => o.piece_id === p.id);
      return { ...p, suggestedSize: match ? match.size : null, currentSize: has ? has.size : null };
    });
  return {
    member: { ...member, pupitre: outfit.pupitre, pupitreLabel: pupitreLabel(outfit.pupitre), cut: outfit.cut },
    season,
    missing: missingReason(outfit),
    pieces,
  };
};

// Inscrit les attributions d'un membre (dans une transaction ouverte) : [{ pieceId, size }]
const assignIn = async (db, member, season, items) => {
  const { rows: pieces } = await db.query(
    `SELECT p.id, p.name, c.name AS collection, c.retired FROM costume_pieces p
       JOIN costume_collections c ON c.id = p.collection_id WHERE p.id = ANY($1) FOR UPDATE OF p`,
    [items.map((i) => i.pieceId)],
  );
  const created = [];
  for (const item of items) {
    const piece = pieces.find((p) => p.id === item.pieceId);
    if (!piece) throw new HttpError(404, "Pièce introuvable");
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
        if (err.code === "23505") throw new HttpError(409, `${member.displayName} a déjà « ${piece.name} » : rendez-le d'abord`);
        throw err;
      });
    created.push({ id: inserted[0].id, piece: piece.name, size });
  }
  return created;
};

const announce = async (db, member, season, created, actor) => {
  await audit(db, {
    actorId: actor.id,
    action: "costume.assign",
    targetType: "member",
    targetId: member.id,
    details: { season: season.label, pieces: created },
  });
  await notify(db, [{ id: member.id }], {
    type: "costume.assign",
    title: `Costume de la saison ${season.label}`,
    body: created.map((c) => `${c.piece} (${c.size})`).join(", "),
    link: "/moi",
  });
};

/**
 * Attribue des pièces à un membre pour la saison en cours : [{ pieceId, size }].
 * Refus si une taille n'est plus disponible ou si le membre a déjà la pièce.
 */
const assign = (userId, items, actor) =>
  withTransaction(async (db) => {
    const member = await activeMember(userId, db);
    const season = await getSeason(null, db);
    const created = await assignIn(db, member, season, items);
    await announce(db, member, season, created, actor);
    flushOutboxLater();
    return created;
  });

/**
 * Habille tout un pupitre (une coupe) avec la dotation de la saison en cours : chaque membre reçoit les pièces qu'il
 * n'a pas encore, dans la taille de son profil si elle est disponible. Ceux qu'on ne peut pas habiller entièrement
 * (taille inconnue ou épuisée) sont listés, avec les pièces restant à leur donner.
 */
const dressGroup = (pupitre, cut, actor) =>
  withTransaction(async (db) => {
    const season = await getSeason(null, db);
    const { rows: members } = await db.query(
      `SELECT id FROM (SELECT u.id, u.costume_cut AS cut, ${MEMBER_PUPITRE} AS pupitre, lower(coalesce(u.nickname, u.first_name)) AS sort
                         FROM users u WHERE u.status = 'actif') m
        WHERE pupitre = $1 AND cut = $2 ORDER BY sort`,
      [pupitre, cut],
    );
    const dressed = [];
    const incomplete = [];
    let already = 0;
    for (const { id } of members) {
      const proposal = await suggest(id, db);
      if (proposal.missing) throw new HttpError(409, proposal.missing);
      const todo = proposal.pieces.filter((p) => !p.currentSize);
      if (!todo.length) already += 1;
      const ready = todo.filter((p) => p.suggestedSize);
      if (ready.length) {
        const created = await assignIn(
          db,
          proposal.member,
          season,
          ready.map((p) => ({ pieceId: p.id, size: p.suggestedSize })),
        );
        await announce(db, proposal.member, season, created, actor);
        dressed.push({ member: proposal.member.displayName, pieces: created });
      }
      const left = todo.filter((p) => !p.suggestedSize).map((p) => p.name);
      if (left.length) incomplete.push({ id, member: proposal.member.displayName, pieces: left });
    }
    flushOutboxLater();
    return { members: members.length, already, dressed, incomplete };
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
            p.id AS piece_id, p.name AS piece, p.part, p.cut, c.id AS collection_id, c.name AS collection,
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
    piece: { id: r.piece_id, name: r.piece, part: r.part, cut: r.cut },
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

module.exports = { suggest, assign, dressGroup, giveBack, listActive, membersWithout };
