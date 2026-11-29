const crypto = require("crypto");

// Jeton aléatoire à envoyer (lien d'invitation, de mot de passe…) et son empreinte à stocker
const createToken = (bytes = 32) => {
  const token = crypto.randomBytes(bytes).toString("hex");
  return { token, tokenHash: hashToken(token) };
};

const hashToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");

// Comparaison en temps constant (codes, secrets)
const safeEqual = (a, b) => {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
};

module.exports = { createToken, hashToken, safeEqual };
