/**
 * Application Express de l'API membres (sans démarrage du serveur : utilisée aussi par les tests).
 */
const express = require("express");
const cookieParser = require("cookie-parser");
const { errorHandler, HttpError } = require("../../../shared/http");
const { config } = require("./config");
const { organisation, lightsEnabled, publicOrganisation } = require("./config/organisation");
const { brandLogoSvg } = require("./lib/brand");
const { router: authRouter } = require("./routes/auth");
const { router: demoRouter } = require("./routes/demo");
const { router: membersRouter, avatarsRouter } = require("./routes/members");
const { router: instrumentsRouter } = require("./routes/instruments");
const { router: repairsRouter } = require("./routes/repairs");
const { router: notificationsRouter } = require("./routes/notifications");
const { router: lightsRouter } = require("./routes/lights");
const { router: adminRouter } = require("./routes/admin");
const { router: activityRouter } = require("./routes/activity");
const { recordServerErrors } = require("./activity/log");
const { router: eventsRouter } = require("./routes/events");
const { router: eventSeriesRouter } = require("./routes/eventSeries");
const { router: calendarRouter } = require("./routes/calendar");
const { router: pushRouter } = require("./routes/push");
const { router: costumesRouter } = require("./routes/costumes");
const { router: costumeLoansRouter } = require("./routes/costumeLoans");
const { router: treasuryRouter } = require("./routes/treasury");
const { router: treasuryEntriesRouter } = require("./routes/treasuryEntries");
const { router: eventResponsesRouter } = require("./routes/eventResponses");
const { router: claimsRouter } = require("./routes/claims");
const { router: clientsRouter } = require("./routes/clients");
const { router: quotesRouter } = require("./routes/quotes");
const { router: organizationRouter } = require("./routes/organization");
const { router: invoicesRouter } = require("./routes/invoices");

const createApp = () => {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);

  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  // Réponses de l'API : jamais mises en cache, jamais interprétées comme autre chose que du JSON
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    res.set("X-Content-Type-Options", "nosniff");
    next();
  });

  app.get("/api/health", (req, res) => res.json({ status: "OK", demo: config.demo.enabled }));
  // Identité de l'organisation et options (publique : affichée avant la connexion)
  app.get("/api/config", (req, res) =>
    res.json({ organisation: publicOrganisation(), demo: { enabled: config.demo.enabled, public: config.demo.public } })
  );
  // Logo : fichier de l'organisation s'il y en a un, sinon généré à partir du nom et des couleurs
  app.get("/api/brand/logo", (req, res, next) => {
    res.set("Cache-Control", "public, max-age=3600");
    if (organisation.logo) return res.sendFile(organisation.logo, (err) => err && next(err));
    res.type("image/svg+xml").send(brandLogoSvg());
  });
  app.use("/api/auth", authRouter);
  app.use("/api/members", membersRouter);
  app.use("/api/avatars", avatarsRouter);
  app.use("/api/instruments", instrumentsRouter);
  app.use("/api/repairs", repairsRouter);
  app.use("/api/notifications", notificationsRouter);
  if (lightsEnabled) app.use("/api/lights", lightsRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/activite", activityRouter);
  app.use("/api/calendrier", calendarRouter);
  app.use("/api/push", pushRouter);
  app.use("/api/costumes/prets", costumeLoansRouter);
  app.use("/api/costumes", costumesRouter);
  app.use("/api/defraiements", claimsRouter);
  app.use("/api/tour/clients", clientsRouter);
  app.use("/api/tour/devis", quotesRouter);
  app.use("/api/tour/association", organizationRouter);
  app.use("/api/tour/factures", invoicesRouter);
  app.use("/api/tresorerie/ecritures", treasuryEntriesRouter);
  app.use("/api/tresorerie", treasuryRouter);
  app.use("/api/events/series", eventSeriesRouter);
  app.use("/api/events/:id", eventResponsesRouter);
  app.use("/api/events", eventsRouter);
  if (config.demo.enabled) app.use("/api/demo", demoRouter);

  app.use("/api", (req, res, next) => next(new HttpError(404, "Ressource introuvable")));
  app.use(recordServerErrors);
  app.use(errorHandler(config.IS_PRODUCTION));
  return app;
};

module.exports = { createApp };
