const { pool } = require("../config/db");
const {
  sha256,
  isAllowedFile,
  cleanOriginalName,
  saveUploadedFile,
  removeFileIfUnused,
  getMediaUsages,
} = require("../services/mediaLibrary");

const PUBLIC_COLUMNS =
  "id, type, filename, mime_type, size, original_name, system_key, title, description, created_at, updated_at";

const withUrl = (media, usages) => ({
  ...media,
  url: `/uploads/content/${media.filename}`,
  is_system: Boolean(media.system_key),
  ...(usages ? { usages: usages.get(media.id) || [] } : {}),
});

/* ----------------------------------
   Upload Media
   Si un fichier identique existe déjà, on renvoie le média existant (pas de doublon).
---------------------------------- */
const uploadMedia = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "Aucun fichier envoyé" });
    }
    if (!isAllowedFile(req.file)) {
      return res.status(400).json({ error: "Type de fichier non autorisé" });
    }

    const checksum = sha256(req.file.buffer);
    const { rows: duplicates } = await pool.query(
      `SELECT ${PUBLIC_COLUMNS} FROM media WHERE checksum = $1 ORDER BY system_key IS NULL, id LIMIT 1`,
      [checksum]
    );
    if (duplicates.length) {
      return res.status(200).json({ ...withUrl(duplicates[0]), duplicate: true });
    }

    const { filename, type } = await saveUploadedFile(req.file);
    const { rows } = await pool.query(
      `INSERT INTO media (type, filename, mime_type, size, original_name, checksum)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${PUBLIC_COLUMNS}`,
      [type, filename, req.file.mimetype, req.file.size, cleanOriginalName(req.file.originalname), checksum]
    );

    res.status(201).json(withUrl(rows[0]));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur serveur" });
  }
};

/* ----------------------------------
   Get Media
   Public : liste simple. Avec ?usage=1 (admin), ajoute où chaque média est utilisé.
---------------------------------- */
const getMedia = async (req, res) => {
  try {
    const { rows } = await pool.query(`SELECT ${PUBLIC_COLUMNS} FROM media ORDER BY created_at DESC, id DESC`);
    res.json(rows.map((m) => withUrl(m)));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur serveur" });
  }
};

const getMediaWithUsage = async (req, res) => {
  try {
    const [{ rows }, usages] = await Promise.all([
      pool.query(`SELECT ${PUBLIC_COLUMNS} FROM media ORDER BY created_at DESC, id DESC`),
      getMediaUsages(),
    ]);
    res.json(rows.map((m) => withUrl(m, usages)));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur serveur" });
  }
};

/* ----------------------------------
   Delete Media
   Refusé pour un média système ou un média encore utilisé sur le site.
---------------------------------- */
const deleteMedia = async (req, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: "Identifiant invalide" });
    }

    const { rows } = await pool.query("SELECT filename, system_key FROM media WHERE id = $1", [id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: "Média introuvable" });
    }
    if (rows[0].system_key) {
      return res.status(403).json({ error: "Ce média est indispensable au site et ne peut pas être supprimé" });
    }

    const usages = (await getMediaUsages()).get(id) || [];
    if (usages.length) {
      return res.status(409).json({
        error: `Média utilisé sur le site (${usages.join(", ")}). Remplacez-le avant de le supprimer.`,
        usages,
      });
    }

    await pool.query("DELETE FROM media WHERE id = $1", [id]);
    await removeFileIfUnused(rows[0].filename);

    res.json({ message: "Média supprimé" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur serveur" });
  }
};

/* ----------------------------------
   Update Media (métadonnées uniquement)
---------------------------------- */
const updateMedia = async (req, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: "Identifiant invalide" });
    }
    const { title, description } = req.body || {};

    const { rows } = await pool.query(
      `UPDATE media SET title = $1, description = $2, updated_at = CURRENT_TIMESTAMP
       WHERE id = $3 RETURNING ${PUBLIC_COLUMNS}`,
      [title ? String(title).slice(0, 255) : null, description ? String(description).slice(0, 2000) : null, id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: "Média introuvable" });
    }

    res.json(withUrl(rows[0]));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur serveur" });
  }
};

module.exports = {
  uploadMedia,
  getMedia,
  getMediaWithUsage,
  updateMedia,
  deleteMedia,
};
