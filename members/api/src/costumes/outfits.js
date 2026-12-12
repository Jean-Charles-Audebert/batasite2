/**
 * Dotations de saison : pour chaque pupitre et chaque coupe (femme, homme), le haut et le bas, ou la pièce unique,
 * que porte tout le pupitre cette saison. Les pièces viennent de n'importe quelles collections ; seule la taille
 * change d'un membre à l'autre. Un membre suit la dotation de son pupitre (instrument principal) et de sa coupe.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");
const { PUPITRES } = require("../lib/pupitres");
const { loadPieces } = require("./collections");

const OUTFIT_CUTS = Object.freeze([
  { key: "femme", label: "Femmes" },
  { key: "homme", label: "Hommes" },
]);
const OUTFIT_CUT_KEYS = OUTFIT_CUTS.map((c) => c.key);

// Rôle de chaque pièce dans la dotation : colonne en base et partie de costume attendue
const SLOTS = Object.freeze([
  { key: "top", column: "top_piece_id", part: "haut" },
  { key: "bottom", column: "bottom_piece_id", part: "bas" },
  { key: "single", column: "single_piece_id", part: "unique" },
]);

// Pupitre d'un membre : celui de son instrument principal, sinon celui de sa fiche
const MEMBER_PUPITRE = `coalesce((SELECT i.pupitre FROM instrument_assignments a JOIN instruments i ON i.id = a.instrument_id
                                   WHERE a.user_id = u.id AND a.end_date IS NULL AND a.is_primary LIMIT 1), u.pupitre)`;

const getSeason = async (seasonId, db = pool) => {
  const { rows } = await db.query(
    seasonId
      ? "SELECT id, label, is_current FROM seasons WHERE id = $1"
      : "SELECT id, label, is_current FROM seasons WHERE is_current",
    seasonId ? [seasonId] : [],
  );
  if (!rows.length) throw new HttpError(404, seasonId ? "Saison introuvable" : "Aucune saison en cours");
  return { id: rows[0].id, label: rows[0].label, current: rows[0].is_current };
};

const listSeasons = async () => {
  const { rows } = await pool.query("SELECT id, label, is_current FROM seasons ORDER BY start_date DESC");
  return rows.map((r) => ({ id: r.id, label: r.label, current: r.is_current }));
};

// Pièces d'une dotation (lignes de costume_outfits) avec leur collection et leur stock
const withPieces = async (rows, db) => {
  const ids = rows.flatMap((r) => SLOTS.map((s) => r[s.column])).filter(Boolean);
  const pieces = new Map((await loadPieces(null, db, ids)).map((p) => [p.id, p]));
  const { rows: names } = await db.query(
    "SELECT p.id, c.id AS collection_id, c.name FROM costume_pieces p JOIN costume_collections c ON c.id = p.collection_id WHERE p.id = ANY($1)",
    [ids],
  );
  for (const n of names) pieces.set(n.id, { ...pieces.get(n.id), collection: { id: n.collection_id, name: n.name } });
  return (row) => Object.fromEntries(SLOTS.map((s) => [s.key, row ? pieces.get(row[s.column]) || null : null]));
};

/**
 * Dotation d'une saison : une case par pupitre et par coupe, avec ses pièces, le nombre de membres concernés et
 * combien portent déjà toutes les pièces ; plus les membres actifs qu'on ne peut pas habiller (coupe ou pupitre
 * inconnu).
 */
const getOutfits = async (seasonId) => {
  const season = await getSeason(seasonId);
  const { rows } = await pool.query("SELECT * FROM costume_outfits WHERE season_id = $1", [season.id]);
  const piecesOf = await withPieces(rows, pool);
  const { rows: members } = await pool.query(
    `SELECT m.pupitre, m.cut, count(*)::int AS members,
            count(*) FILTER (WHERE o.season_id IS NOT NULL AND NOT EXISTS (
              SELECT 1 FROM unnest(ARRAY[o.top_piece_id, o.bottom_piece_id, o.single_piece_id]) AS piece(id)
               WHERE piece.id IS NOT NULL AND NOT EXISTS (
                 SELECT 1 FROM costume_assignments a WHERE a.user_id = m.id AND a.piece_id = piece.id AND a.returned_on IS NULL))
            )::int AS dressed
       FROM (SELECT u.id, u.costume_cut AS cut, ${MEMBER_PUPITRE} AS pupitre FROM users u WHERE u.status = 'actif') m
       LEFT JOIN costume_outfits o ON o.season_id = $1 AND o.pupitre = m.pupitre AND o.cut = m.cut
      GROUP BY m.pupitre, m.cut`,
    [season.id],
  );
  const count = (pupitre, cut) => members.find((m) => m.pupitre === pupitre && m.cut === cut) || { members: 0, dressed: 0 };
  const outfits = PUPITRES.flatMap((p) =>
    OUTFIT_CUTS.map((c) => ({
      pupitre: p.key,
      pupitreLabel: p.label,
      cut: c.key,
      cutLabel: c.label,
      ...piecesOf(rows.find((r) => r.pupitre === p.key && r.cut === c.key)),
      ...count(p.key, c.key),
    })),
  );
  const unknown = members.filter((m) => !m.cut || !m.pupitre).reduce((total, m) => total + m.members, 0);
  return { season, outfits, unknown };
};

// Dotation d'un membre pour une saison : { pupitre, cut, top, bottom, single }, ou les raisons de son absence
const outfitOf = async (userId, seasonId, db = pool) => {
  const { rows } = await db.query(`SELECT u.costume_cut AS cut, ${MEMBER_PUPITRE} AS pupitre FROM users u WHERE u.id = $1`, [
    userId,
  ]);
  const { cut = null, pupitre = null } = rows[0] || {};
  const { rows: outfit } = await db.query("SELECT * FROM costume_outfits WHERE season_id = $1 AND pupitre = $2 AND cut = $3", [
    seasonId,
    pupitre,
    cut,
  ]);
  return { cut, pupitre, defined: outfit.length > 0, ...(await withPieces(outfit, db))(outfit[0]) };
};

/**
 * Fixe la dotation d'un pupitre et d'une coupe : { topPieceId, bottomPieceId, singlePieceId } (null = aucune).
 * Chaque pièce doit être de la bonne partie et de la coupe voulue (ou mixte) ; tout à null efface la case.
 */
const setOutfit = (seasonId, pupitre, cut, data, actor) =>
  withTransaction(async (db) => {
    const season = await getSeason(seasonId, db);
    if (!PUPITRES.some((p) => p.key === pupitre)) throw new HttpError(404, "Pupitre inconnu");
    if (!OUTFIT_CUT_KEYS.includes(cut)) throw new HttpError(404, "Coupe inconnue");
    const ids = SLOTS.map((s) => data[`${s.key}PieceId`] ?? null);
    if (ids[2] && (ids[0] || ids[1])) throw new HttpError(400, "Une pièce unique remplace le haut et le bas");
    const { rows: pieces } = await db.query("SELECT id, name, part, cut FROM costume_pieces WHERE id = ANY($1)", [
      ids.filter(Boolean),
    ]);
    SLOTS.forEach((slot, i) => {
      if (!ids[i]) return;
      const piece = pieces.find((p) => p.id === ids[i]);
      if (!piece) throw new HttpError(404, "Pièce introuvable");
      if (piece.part !== slot.part)
        throw new HttpError(400, `« ${piece.name} » n'est pas un ${slot.part === "unique" ? "pièce unique" : slot.part}`);
      if (piece.cut !== cut && piece.cut !== "mixte") throw new HttpError(400, `« ${piece.name} » n'est pas en coupe ${cut}`);
    });
    if (ids.every((id) => !id)) {
      await db.query("DELETE FROM costume_outfits WHERE season_id = $1 AND pupitre = $2 AND cut = $3", [season.id, pupitre, cut]);
    } else {
      await db.query(
        `INSERT INTO costume_outfits (season_id, pupitre, cut, top_piece_id, bottom_piece_id, single_piece_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (season_id, pupitre, cut) DO UPDATE
           SET top_piece_id = $4, bottom_piece_id = $5, single_piece_id = $6`,
        [season.id, pupitre, cut, ...ids],
      );
    }
    await audit(db, {
      actorId: actor.id,
      action: "costume.outfit",
      targetType: "season",
      targetId: season.id,
      details: { pupitre, cut, pieces: pieces.map((p) => p.name) },
    });
  });

module.exports = { OUTFIT_CUTS, SLOTS, MEMBER_PUPITRE, getSeason, listSeasons, getOutfits, outfitOf, setOutfit };
