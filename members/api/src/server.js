const { config, validateConfig } = require("./config");
const { pool } = require("./db/pool");
const { migrate } = require("./db/migrate");
const { createApp } = require("./app");
const { startEmailScheduler } = require("./notifications/service");
const { startReminderScheduler } = require("./events/notifications");
const { startCleanupScheduler } = require("./events/cleanup");
const { startActivityCleanup } = require("./activity/retention");

// Démo publique : données remises à zéro chaque nuit (heure locale du conteneur, TZ)
const startNightlyReset = () => {
  let lastReset = null;
  const tick = async () => {
    const now = new Date();
    const today = now.toDateString();
    if (now.getHours() !== config.demo.resetHour || lastReset === today) return;
    lastReset = today;
    try {
      const { seedDemo } = require("./demo/seed");
      await seedDemo();
      console.log(`✓ Démo publique remise à zéro (${now.toISOString()})`);
    } catch (err) {
      console.error("✗ Remise à zéro de la démo :", err.message);
    }
  };
  setInterval(tick, 5 * 60 * 1000).unref();
};

const start = async () => {
  try {
    validateConfig();
    await migrate();

    // En démo, les données sont réinitialisées à chaque démarrage (donc à chaque déploiement),
    // pour que le jeu de démo suive toujours le code
    if (config.demo.enabled) {
      const { seedDemo } = require("./demo/seed");
      await seedDemo();
    }

    startEmailScheduler();
    startReminderScheduler();
    startCleanupScheduler();
    startActivityCleanup();
    if (config.demo.public) startNightlyReset();

    createApp().listen(config.port, () => {
      console.log(`✓ API membres sur le port ${config.port}${config.demo.enabled ? " (mode démo)" : ""}`);
    });
  } catch (err) {
    console.error("✗ Démarrage impossible :", err.message);
    process.exit(1);
  }
};

process.on("SIGTERM", async () => {
  await pool.end();
  process.exit(0);
});

start();
