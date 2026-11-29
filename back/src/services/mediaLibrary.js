/**
 * Médiathèque : fichiers uploadés, médias système et détection des usages.
 */
const path = require("path");
const fs = require("fs").promises;
const crypto = require("crypto");
const { pool } = require("../config/db");

// Même dossier en dev (back/uploads/content) et en Docker (/app/uploads/content, volume)
const UPLOADS_DIR = path.join(__dirname, "../../uploads/content");
const ASSETS_DIR = path.join(__dirname, "../assets");

// Types autorisés -> extension imposée (on ne fait jamais confiance au nom d'origine)
const ALLOWED_TYPES = {
  "image/jpeg": { ext: ".jpg", type: "image" },
  "image/png": { ext: ".png", type: "image" },
  "image/gif": { ext: ".gif", type: "image" },
  "image/webp": { ext: ".webp", type: "image" },
  "image/avif": { ext: ".avif", type: "image" },
  "image/svg+xml": { ext: ".svg", type: "image" },
  "video/mp4": { ext: ".mp4", type: "video" },
  "video/webm": { ext: ".webm", type: "video" },
  "font/woff": { ext: ".woff", type: "font" },
  "font/woff2": { ext: ".woff2", type: "font" },
  "font/ttf": { ext: ".ttf", type: "font" },
  "font/otf": { ext: ".otf", type: "font" },
};

/**
 * Médias système : toujours présents, jamais supprimables.
 * Le fichier source est embarqué dans l'image Docker (src/assets) et restauré s'il manque.
 */
const SYSTEM_MEDIA = [
  {
    key: "event-placeholder",
    filename: "A_VENIR.gif",
    mimeType: "image/gif",
    originalName: "A_VENIR.gif",
  },
];

const sha256 = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex");

const isAllowedFile = (file) => Boolean(ALLOWED_TYPES[file?.mimetype]);

// Nom d'origine affiché dans la médiathèque (jamais utilisé comme chemin)
const cleanOriginalName = (name) =>
  String(name || "")
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .trim()
    .slice(0, 255) || null;

const filePathFor = (filename) => path.join(UPLOADS_DIR, path.basename(filename));

const saveUploadedFile = async (file) => {
  const allowed = ALLOWED_TYPES[file.mimetype];
  const filename = `${crypto.randomBytes(12).toString("hex")}-${Date.now()}${allowed.ext}`;
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
  await fs.writeFile(filePathFor(filename), file.buffer);
  return { filename, type: allowed.type };
};

// Supprime le fichier seulement si plus aucun média ne le référence
const removeFileIfUnused = async (filename) => {
  const { rows } = await pool.query("SELECT COUNT(*)::int AS count FROM media WHERE filename = $1", [filename]);
  if (rows[0].count > 0) return;
  try {
    await fs.unlink(filePathFor(filename));
  } catch {
    // Le fichier peut déjà ne plus exister
  }
};

/* ----------------------------------
   Schéma (migrations idempotentes)
---------------------------------- */
const ensureMediaSchema = async () => {
  await pool.query(`
    ALTER TABLE media
      ADD COLUMN IF NOT EXISTS original_name TEXT,
      ADD COLUMN IF NOT EXISTS checksum TEXT,
      ADD COLUMN IF NOT EXISTS system_key TEXT,
      ADD COLUMN IF NOT EXISTS title TEXT,
      ADD COLUMN IF NOT EXISTS description TEXT
  `);
  await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS media_system_key_idx ON media (system_key) WHERE system_key IS NOT NULL");
  await pool.query("CREATE INDEX IF NOT EXISTS media_checksum_idx ON media (checksum)");
};

/* ----------------------------------
   Médias système toujours présents
---------------------------------- */
const ensureSystemMedia = async () => {
  await fs.mkdir(UPLOADS_DIR, { recursive: true });

  for (const sys of SYSTEM_MEDIA) {
    const target = filePathFor(sys.filename);

    // Restaure le fichier depuis les assets embarqués s'il a disparu du volume
    try {
      await fs.access(target);
    } catch {
      await fs.copyFile(path.join(ASSETS_DIR, sys.filename), target);
      console.log(`✓ Fichier système restauré : ${sys.filename}`);
    }

    const buffer = await fs.readFile(target);
    const checksum = sha256(buffer);

    const { rows: existing } = await pool.query("SELECT id FROM media WHERE system_key = $1", [sys.key]);
    if (existing.length) continue;

    // Réutilise une ligne existante pointant déjà sur ce fichier, sinon en crée une
    const { rows: sameFile } = await pool.query(
      "SELECT id FROM media WHERE filename = $1 ORDER BY id LIMIT 1",
      [sys.filename]
    );
    if (sameFile.length) {
      await pool.query(
        "UPDATE media SET system_key = $1, checksum = $2, original_name = COALESCE(original_name, $3) WHERE id = $4",
        [sys.key, checksum, sys.originalName, sameFile[0].id]
      );
    } else {
      await pool.query(
        `INSERT INTO media (type, filename, mime_type, size, original_name, checksum, system_key)
         VALUES ('image', $1, $2, $3, $4, $5, $6)`,
        [sys.filename, sys.mimeType, buffer.length, sys.originalName, checksum, sys.key]
      );
    }
    console.log(`✓ Média système "${sys.key}" en place`);
  }
};

// Calcule l'empreinte des médias qui n'en ont pas encore (détection des doublons)
const backfillChecksums = async () => {
  const { rows } = await pool.query("SELECT id, filename FROM media WHERE checksum IS NULL");
  for (const row of rows) {
    try {
      const buffer = await fs.readFile(filePathFor(row.filename));
      await pool.query("UPDATE media SET checksum = $1, size = COALESCE(size, $2) WHERE id = $3", [
        sha256(buffer),
        buffer.length,
        row.id,
      ]);
    } catch {
      // Fichier absent : on laisse tel quel
    }
  }
};

/* ----------------------------------
   Usages d'un média dans le contenu du site
---------------------------------- */
// Parcourt les sections et renvoie où chaque mediaId est utilisé
const collectMediaUsages = (sections) => {
  const usages = new Map();
  const add = (id, label) => {
    const key = Number(id);
    if (!Number.isInteger(key)) return;
    if (!usages.has(key)) usages.set(key, []);
    usages.get(key).push(label);
  };

  for (const section of sections || []) {
    const s = section.settings || {};
    if (s.backgroundMediaId) add(s.backgroundMediaId, `${section.id} : image de fond`);
    if (s.logoMediaId) add(s.logoMediaId, `${section.id} : logo`);
    for (const e of s.events || []) {
      if (e.mediaId) add(e.mediaId, `Événement « ${e.title || e.id} »`);
    }
    for (const img of s.images || []) {
      if (img.mediaId) add(img.mediaId, `Galerie « ${img.alt || img.id} »`);
    }
  }
  return usages;
};

const getMediaUsages = async () => {
  const { rows } = await pool.query("SELECT sections FROM site LIMIT 1");
  return collectMediaUsages(rows[0]?.sections);
};

module.exports = {
  UPLOADS_DIR,
  ALLOWED_TYPES,
  sha256,
  isAllowedFile,
  cleanOriginalName,
  saveUploadedFile,
  removeFileIfUnused,
  ensureMediaSchema,
  ensureSystemMedia,
  backfillChecksums,
  collectMediaUsages,
  getMediaUsages,
};
