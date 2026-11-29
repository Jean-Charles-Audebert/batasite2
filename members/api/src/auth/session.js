/**
 * Session : deux jetons signés dans des cookies HttpOnly (illisibles par le JavaScript de la page).
 *  - accès   (15 min)  : envoyé sur /api
 *  - refresh (30 jours) : envoyé seulement sur /api/auth, sert à renouveler l'accès
 * Chaque jeton porte la "token_version" du membre : l'incrémenter révoque toutes ses sessions.
 */
const jwt = require("jsonwebtoken");
const { config } = require("../config");

const ACCESS_COOKIE = "members_at";
const REFRESH_COOKIE = "members_rt";

const baseCookie = () => ({
  httpOnly: true,
  secure: config.IS_PRODUCTION,
  sameSite: "strict",
});

const accessCookieOptions = () => ({ ...baseCookie(), path: "/api", maxAge: 15 * 60 * 1000 });
const refreshCookieOptions = () => ({
  ...baseCookie(),
  path: "/api/auth",
  maxAge: config.auth.refreshTtlDays * 24 * 60 * 60 * 1000,
});

const signAccess = (member) =>
  jwt.sign({ sub: member.id, tv: member.tokenVersion, typ: "access" }, config.auth.accessSecret, {
    expiresIn: config.auth.accessTtl,
    algorithm: "HS256",
  });

const signRefresh = (member) =>
  jwt.sign({ sub: member.id, tv: member.tokenVersion, typ: "refresh" }, config.auth.refreshSecret, {
    expiresIn: `${config.auth.refreshTtlDays}d`,
    algorithm: "HS256",
  });

const verify = (token, type) => {
  const secret = type === "access" ? config.auth.accessSecret : config.auth.refreshSecret;
  const payload = jwt.verify(token, secret, { algorithms: ["HS256"] });
  if (payload.typ !== type) throw new Error("Type de jeton invalide");
  return payload;
};

const startSession = (res, member) => {
  res.cookie(ACCESS_COOKIE, signAccess(member), accessCookieOptions());
  res.cookie(REFRESH_COOKIE, signRefresh(member), refreshCookieOptions());
};

const renewAccess = (res, member) => {
  res.cookie(ACCESS_COOKIE, signAccess(member), accessCookieOptions());
};

const endSession = (res) => {
  res.clearCookie(ACCESS_COOKIE, { ...baseCookie(), path: "/api" });
  res.clearCookie(REFRESH_COOKIE, { ...baseCookie(), path: "/api/auth" });
};

module.exports = { ACCESS_COOKIE, REFRESH_COOKIE, verify, startSession, renewAccess, endSession };
