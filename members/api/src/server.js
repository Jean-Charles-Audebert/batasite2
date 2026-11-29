const { config, validateConfig } = require("./config");
const { pool } = require("./db/pool");
const { migrate } = require("./db/migrate");
const { createApp } = require("./app");

const start = async () => {
  try {
    validateConfig();
    await migrate();

    // En démo, une base vide est remplie automatiquement
    if (config.demo.enabled) {
      const { rows } = await pool.query("SELECT COUNT(*)::int AS n FROM users");
      if (rows[0].n === 0) {
        const { seedDemo } = require("./demo/seed");
        await seedDemo();
      }
    }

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
