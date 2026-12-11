/**
 * Effacement automatique des événements proposés par les membres, quelques semaines après leur date
 * (MEMBER_EVENT_RETENTION_DAYS, 28 jours par défaut) : ils ne comptent ni dans l'historique ni dans les statistiques.
 * Réponses et invités partent avec eux. Vérifié toutes les heures.
 */
const { config } = require("../config");
const { withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");

const DAY = 24 * 3600 * 1000;

// Date d'effacement d'un événement de membre (null pour les autres)
const deletesAt = (row) =>
  row.kind === "membre" ? new Date((row.ends_at || row.starts_at).getTime() + config.memberEventRetentionDays * DAY) : null;

const purgeMemberEvents = () =>
  withTransaction(async (db) => {
    const { rows } = await db.query(
      `DELETE FROM events
        WHERE kind = 'membre' AND coalesce(ends_at, starts_at) < now() - make_interval(days => $1)
        RETURNING id, title`,
      [config.memberEventRetentionDays]
    );
    for (const e of rows) {
      await audit(db, { actorId: null, action: "event.purge", targetType: "event", targetId: e.id, details: { title: e.title } });
    }
    return rows.length;
  });

const startCleanupScheduler = () => {
  const tick = () => purgeMemberEvents().catch((err) => console.error("Effacement des événements de membres :", err.message));
  const timer = setInterval(tick, 3600 * 1000);
  timer.unref();
  tick();
};

module.exports = { deletesAt, purgeMemberEvents, startCleanupScheduler };
