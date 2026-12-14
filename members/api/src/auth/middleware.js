const { HttpError } = require("../../../../shared/http");
const { ACCESS_COOKIE, verify } = require("./session");
const { loadMemberContext, hasPermission } = require("./permissions");

/**
 * Exige une session valide. Recharge le membre depuis la base à chaque requête :
 * un membre archivé, supprimé ou déconnecté partout perd l'accès immédiatement,
 * et ses droits sont toujours ceux de la base (jamais ceux figés dans le jeton).
 */
const requireAuth = async (req, res, next) => {
  try {
    const token = req.cookies?.[ACCESS_COOKIE];
    if (!token) throw new HttpError(401, "Connexion requise");

    let payload;
    try {
      payload = verify(token, "access");
    } catch {
      throw new HttpError(401, "Session expirée");
    }

    const member = await loadMemberContext(payload.sub);
    if (!member || member.tokenVersion !== payload.tv) throw new HttpError(401, "Session expirée");

    req.member = member;
    next();
  } catch (err) {
    next(err);
  }
};

// Exige une permission précise (après requireAuth)
const requirePermission = (permission) => (req, res, next) => {
  if (!hasPermission(req.member, permission)) {
    return next(new HttpError(403, "Accès non autorisé"));
  }
  next();
};

// Exige au moins une des permissions (après requireAuth)
const requireAny =
  (...permissions) =>
  (req, res, next) =>
    permissions.some((p) => hasPermission(req.member, p)) ? next() : next(new HttpError(403, "Accès non autorisé"));

module.exports = { requireAuth, requirePermission, requireAny };
