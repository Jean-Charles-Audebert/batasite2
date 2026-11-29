const { pool } = require("../config/db");
const path = require("path");
const fs = require("fs").promises;
const crypto = require("crypto");

// Même dossier en dev (back/uploads/content) et en Docker (/app/uploads/content, volume)
const UPLOADS_DIR = path.join(__dirname, "../../uploads/content");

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

const saveUploadedFile = async (file) => {
  const allowed = ALLOWED_TYPES[file.mimetype];
  const filename = `${crypto.randomBytes(12).toString("hex")}-${Date.now()}${allowed.ext}`;
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOADS_DIR, filename), file.buffer);
  return { filename, type: allowed.type };
};

// Supprime un fichier du dossier d'uploads, sans jamais en sortir
const removeUploadedFile = async (filename) => {
  const filePath = path.join(UPLOADS_DIR, path.basename(filename));
  try {
    await fs.unlink(filePath);
  } catch {
    // Le fichier peut déjà ne plus exister
  }
};

const isAllowedFile = (file) => Boolean(ALLOWED_TYPES[file?.mimetype]);

/* ----------------------------------
   Upload Media
---------------------------------- */
const uploadMedia = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file provided" });
    }

    if (!isAllowedFile(req.file)) {
      return res.status(400).json({ error: "Type de fichier non autorisé" });
    }

    const { filename, type } = await saveUploadedFile(req.file);
    const mimeType = req.file.mimetype;

    // Save to DB
    const { rows } = await pool.query(
      "INSERT INTO media (type, filename, mime_type, size) VALUES ($1, $2, $3, $4) RETURNING *",
      [type, filename, mimeType, req.file.size]
    );

    res.status(201).json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur serveur" });
  }
};

/* ----------------------------------
   Get Media
---------------------------------- */
const getMedia = async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT * FROM media ORDER BY created_at DESC");
    // Ajoute l'URL complète pour chaque média
    const mediasWithUrl = rows.map(media => ({
      ...media,
      url: `/uploads/content/${media.filename}`
    }));
    res.json(mediasWithUrl);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur serveur" });
  }
};

/* ----------------------------------
   Delete Media
---------------------------------- */
const deleteMedia = async (req, res) => {
  try {
    const { id } = req.params;

    const { rows } = await pool.query("SELECT filename FROM media WHERE id = $1", [id]);

    if (rows.length === 0) {
      return res.status(404).json({ error: "Media not found" });
    }

    await removeUploadedFile(rows[0].filename);

    // Delete from DB
    await pool.query("DELETE FROM media WHERE id = $1", [id]);

    res.json({ message: "Media deleted" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur serveur" });
  }
};

/* ----------------------------------
   Update Media
---------------------------------- */
const updateMedia = async (req, res) => {
  try {
    const { id } = req.params;
    const { type, title, description } = req.body;

    // Check if replacing file
    if (req.file) {
      if (!isAllowedFile(req.file)) {
        return res.status(400).json({ error: "Type de fichier non autorisé" });
      }

      // Get old file info
      const { rows: oldRows } = await pool.query("SELECT filename FROM media WHERE id = $1", [id]);
      if (oldRows.length === 0) {
        return res.status(404).json({ error: "Media not found" });
      }

      // Remplace le fichier
      await removeUploadedFile(oldRows[0].filename);
      const { filename: newFilename, type: newType } = await saveUploadedFile(req.file);

      const { rows } = await pool.query(
        "UPDATE media SET type = $1, filename = $2, mime_type = $3, size = $4, updated_at = CURRENT_TIMESTAMP WHERE id = $5 RETURNING *",
        [newType, newFilename, req.file.mimetype, req.file.size, id]
      );

      return res.json(rows[0]);
    }

    // Just update metadata
    const { rows } = await pool.query(
      "UPDATE media SET type = $1, title = $2, description = $3 WHERE id = $4 RETURNING *",
      [type || "image", title || null, description || null, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: "Media not found" });
    }

    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur serveur" });
  }
};

module.exports = {
  uploadMedia,
  getMedia,
  updateMedia,
  deleteMedia,
};
