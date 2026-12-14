const { config, validateConfig } = require("./config");
const { pool } = require("./db/pool");
const { migrate } = require("./db/migrate");
const { createApp } = require("./app");
const { startEmailScheduler } = require("./notifications/service");
const { startReminderScheduler } = require("./events/notifications");
const { startCleanupScheduler } = require("./events/cleanup");
const { startActivityCleanup } = require("./activity/retention");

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
