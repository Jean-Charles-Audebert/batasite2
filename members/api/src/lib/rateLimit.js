const { rateLimit } = require("express-rate-limit");
const { clientIp } = require("../../../../shared/http");
const { config } = require("../config");

const make = (windowMinutes, limit, message, extra = {}) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: message },
    keyGenerator: clientIp(config.behindCloudflare),
    skip: () => config.IS_TEST,
    ...extra,
  });

// Connexion : 10 échecs / 15 min (les réussites ne comptent pas)
const loginLimiter = make(15, 10, "Trop de tentatives, réessayez dans 15 minutes", {
  skipSuccessfulRequests: true,
});

// Accès démo : 20 / 15 min
const demoLimiter = make(15, 20, "Trop de tentatives, réessayez plus tard");

module.exports = { loginLimiter, demoLimiter };
