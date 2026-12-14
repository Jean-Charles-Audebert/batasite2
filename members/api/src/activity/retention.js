/**
 * Effacement du journal d'activité après ACTIVITY_RETENTION_DAYS jours (90 par défaut). Vérifié toutes les heures.
 */
const { config } = require("../config");
const { pool } = require("../db/pool");

const purgeActivity = async () =>
  (
    await pool.query("DELETE FROM activity_log WHERE created_at < now() - make_interval(days => $1)", [
      config.activityRetentionDays,
    ])
  ).rowCount;

const startActivityCleanup = () => {
  const tick = () => purgeActivity().catch((err) => console.error("Effacement du journal d'activité :", err.message));
  const timer = setInterval(tick, 3600 * 1000);
  timer.unref();
  tick();
};

module.exports = { purgeActivity, startActivityCleanup };
