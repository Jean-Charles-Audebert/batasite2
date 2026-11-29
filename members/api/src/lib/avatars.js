/**
 * Avatars : images carrées 512 px en WebP, stockées hors du dossier public
 * et servies uniquement aux membres connectés (GET /api/avatars/:fichier).
 */
const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");

const AVATAR_DIR = path.resolve(process.env.AVATAR_DIR || path.join(__dirname, "../../data/avatars"));
const FILE_RE = /^[a-f0-9]{24}\.webp$/;

const avatarUrl = (file) => (file ? `/api/avatars/${file}` : null);

const isAvatarFile = (file) => FILE_RE.test(String(file || ""));

// Recadre (carré centré sur le sujet), redimensionne et ré-encode : aucune donnée EXIF conservée
const saveAvatar = async (buffer) => {
  const sharp = require("sharp");
  const output = await sharp(buffer, { failOn: "error" })
    .rotate()
    .resize(512, 512, { fit: "cover", position: "attention" })
    .webp({ quality: 82 })
    .toBuffer();
  await fs.mkdir(AVATAR_DIR, { recursive: true });
  const file = `${crypto.randomBytes(12).toString("hex")}.webp`;
  await fs.writeFile(path.join(AVATAR_DIR, file), output);
  return file;
};

const removeAvatar = async (file) => {
  if (!isAvatarFile(file)) return;
  await fs.unlink(path.join(AVATAR_DIR, file)).catch(() => {});
};

module.exports = { AVATAR_DIR, avatarUrl, isAvatarFile, saveAvatar, removeAvatar };
