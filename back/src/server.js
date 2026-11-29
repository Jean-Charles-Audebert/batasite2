const express = require("express");
const path = require("path");
const cookieParser = require("cookie-parser");

// Load env file based on NODE_ENV
const envFile = process.env.NODE_ENV === "production" ? ".env" : ".env.local";
require("dotenv").config({
  path: path.resolve(__dirname, `../${envFile}`),
});

const { pool, testConnection, initDb, seedAdmins, seedMedia, seedContent } = require("./config/db");
const { ensureMediaSchema, ensureSystemMedia, backfillChecksums } = require("./services/mediaLibrary");
const { corsOrigins, trustProxy, validateEnv, IS_PRODUCTION } = require("./config/app");

const authRoutes = require("./routes/auth");
const siteRoutes = require("./routes/site");
const mediaRoutes = require("./routes/media");
const contactRoutes = require("./routes/contact");
const adminsRoutes = require("./routes/admins");

const app = express();
const PORT = process.env.PORT || 5000;

app.disable("x-powered-by");
// Nombre de reverse proxies devant l'API, pour obtenir l'IP réelle du visiteur
app.set("trust proxy", trustProxy);

/* ----------------------------------
   Middleware
---------------------------------- */
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ limit: "10mb", extended: true }));
app.use(cookieParser());

// CORS
app.use((req, res, next) => {
  const origin = req.headers.origin;
  
  if (origin && (corsOrigins.includes(origin) || !IS_PRODUCTION)) {
    res.header("Access-Control-Allow-Origin", origin);
    res.header("Vary", "Origin");
    res.header("Access-Control-Allow-Credentials", "true");
    res.header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS, PUT");
    res.header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With");
    res.header("Access-Control-Max-Age", "3600");
  }
  
  if (req.method === "OPTIONS") {
    res.sendStatus(200);
  } else {
    next();
  }
});

// Fichiers uploadés : servis comme contenu passif uniquement
// (empêche l'exécution de scripts, ex. SVG ou HTML piégé ouvert directement)
app.use(
  "/uploads",
  express.static(path.join(__dirname, "../uploads"), {
    dotfiles: "deny",
    index: false,
    setHeaders: (res) => {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox");
    },
  })
);

/* ----------------------------------
   Routes
---------------------------------- */
app.use("/api/auth", authRoutes);
app.use("/api/site", siteRoutes);
app.use("/api/media", mediaRoutes);
app.use("/api/contact", contactRoutes);
app.use("/api/admins", adminsRoutes);

app.get("/api/health", (req, res) => {
  res.json({ status: "OK", timestamp: new Date().toISOString() });
});

/* ----------------------------------
   Error handling
---------------------------------- */
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  // Ne pas exposer le détail des erreurs internes en production
  const message = status >= 500 && IS_PRODUCTION ? "Erreur serveur" : err.message || "Erreur serveur";
  res.status(status).json({ error: message });
});

/* ----------------------------------
   Init & Start
---------------------------------- */
const start = async () => {
  try {
    validateEnv();

    // Crée les tables manquantes et remplit une base vide (sans rien écraser)
    await initDb();
    await seedAdmins();
    await seedMedia();
    await seedContent();
    await ensureMediaSchema();
    await ensureSystemMedia();
    await backfillChecksums();

    // Start listening
    app.listen(PORT, () => {
      console.log(`\n✓ Server running on http://localhost:${PORT}`);
      console.log(`✓ API Health: http://localhost:${PORT}/api/health\n`);
    });
  } catch (err) {
    console.error("\n✗ Failed to start server:", err);
    process.exit(1);
  }
};

// Graceful shutdown
process.on("SIGTERM", async () => {
  await pool.end();
  process.exit(0);
});

start();
