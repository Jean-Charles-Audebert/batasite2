/**
 * Démo publique (DEMO_PUBLIC=true) : aucun fichier envoyé par les visiteurs (photo, justificatif), car ce contenu
 * non modéré serait visible de tous.
 */
const { HttpError } = require("../../../../shared/http");
const { config } = require("../config");

const noPublicUpload = (req, res, next) =>
  config.demo.public ? next(new HttpError(403, "Envoi de fichier désactivé dans la démo publique")) : next();

module.exports = { noPublicUpload };
