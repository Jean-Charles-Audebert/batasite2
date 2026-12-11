/**
 * Réception d'une image envoyée par formulaire (avatar, photo de costume) : en mémoire, 8 Mo au plus,
 * JPEG, PNG ou WebP. L'image est ensuite ré-encodée par lib/avatars.js (aucune donnée EXIF conservée).
 */
const multer = require("multer");
const { HttpError } = require("../../../../shared/http");

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ok = ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype);
    cb(ok ? null : new HttpError(400, "Format accepté : JPEG, PNG ou WebP"), ok);
  },
});

module.exports = { imageUpload };
