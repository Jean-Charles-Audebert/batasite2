/**
 * Réception d'un justificatif (photo ou PDF) envoyé par formulaire, en mémoire.
 * Les photos sont redressées, réduites à 2000 px et ré-encodées en WebP : aucune donnée EXIF
 * (position GPS comprise) n'est conservée. Les PDF sont gardés tels quels après vérification de leur en-tête.
 */
const { noPublicUpload } = require("./publicDemo");
const multer = require("multer");
const { HttpError } = require("../../../../shared/http");

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PDF_MAX = 5 * 1024 * 1024;

const documentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ok = IMAGE_TYPES.includes(file.mimetype) || file.mimetype === "application/pdf";
    cb(ok ? null : new HttpError(400, "Format accepté : photo (JPEG, PNG, WebP) ou PDF"), ok);
  },
});

// Middleware de réception du champ « field » : un fichier trop lourd donne une erreur 400 lisible
const receiveDocument = (field) => (req, res, next) =>
  noPublicUpload(req, res, (blocked) => (blocked ? next(blocked) : receive(field, req, res, next)));

const receive = (field, req, res, next) =>
  documentUpload.single(field)(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      return next(
        new HttpError(400, err.code === "LIMIT_FILE_SIZE" ? "Fichier trop lourd (12 Mo au plus)" : "Envoi de fichier invalide"),
      );
    }
    next(err);
  });

// Nom affiché : sans chemin ni caractères de contrôle, extension adaptée au contenu
const cleanName = (original, extension) => {
  const base = String(original || "justificatif")
    .replace(/^.*[\\/]/, "")
    .replace(/\.[^.]*$/, "")
    .replace(/[\p{Cc}"]/gu, "")
    .trim()
    .slice(0, 80);
  return `${base || "justificatif"}.${extension}`;
};

// Fichier reçu par multer -> { name, mime, content } prêt à stocker
const prepareDocument = async (file) => {
  if (!file) throw new HttpError(400, "Aucun fichier reçu");
  if (file.mimetype === "application/pdf") {
    if (file.buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw new HttpError(400, "Ce fichier n'est pas un PDF valide");
    if (file.buffer.length > PDF_MAX) throw new HttpError(400, "PDF trop lourd (5 Mo au plus)");
    return { name: cleanName(file.originalname, "pdf"), mime: "application/pdf", content: file.buffer };
  }
  const sharp = require("sharp");
  const content = await sharp(file.buffer, { failOn: "error" })
    .rotate()
    .resize(2000, 2000, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer()
    .catch(() => {
      throw new HttpError(400, "Image illisible");
    });
  return { name: cleanName(file.originalname, "webp"), mime: "image/webp", content };
};

module.exports = { receiveDocument, prepareDocument };
