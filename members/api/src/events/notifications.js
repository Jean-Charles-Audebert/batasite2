/**
 * Notifications de l'agenda :
 *  - à la création d'un événement (sauf les répétitions), à tous les membres actifs ;
 *  - relances des prestations qui ont une date limite de réponse : à partir de 72 h avant cette date,
 *    toutes les 24 h, aux membres qui n'ont pas encore répondu, jusqu'au verrou (J-14) ou à l'événement.
 */
const { organisation } = require("../config/organisation");
const { config } = require("../config");
const { pool, withTransaction } = require("../db/pool");
const { notify, flushOutboxLater } = require("../notifications/service");

const REMINDER_START_HOURS = 72;
const REMINDER_EVERY_HOURS = 24;

const when = (iso) =>
  new Date(iso).toLocaleString("fr-FR", {
    timeZone: config.timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
const day = (isoDay) => new Date(`${isoDay}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const where = (event) => event.venue?.name || event.place;

const activeMembers = async (db, exceptId) => {
  const { rows } = await db.query("SELECT id FROM users WHERE status = 'actif' AND id <> $1", [exceptId]);
  return rows;
};

// Nouvel événement : tout le monde est prévenu, sauf pour les répétitions (trop fréquentes)
const notifyCreated = async (db, event, actor) => {
  if (event.kind === "repetition" || event.status === "annule" || event.status === "sans_suite") return;
  const label = { prestation: "Nouvelle prestation", membre: `${actor.displayName} propose` }[event.kind] || "Nouvel événement";
  const details = [when(event.startsAt), where(event), event.respondBy && `réponse avant le ${day(event.respondBy)}`].filter(Boolean);
  await notify(db, await activeMembers(db, actor.id), {
    type: "event.new",
    title: `${label} : ${event.title}`,
    body: details.join(" · "),
    link: `/agenda/${event.id}`,
    emailSubject: `[${organisation.shortName}] ${label} : ${event.title}`,
    emailText: [`${label} à l'agenda : ${event.title}.`, ...details.map((d) => `– ${d}`), "Indiquez si vous venez :"].join("\n"),
  });
};

/**
 * Relances dues : membres actifs sans réponse, pour les prestations ouvertes dont la date limite approche,
 * pas encore relancés depuis 24 h. Retourne le nombre de relances envoyées.
 */
const sendReminders = () =>
  withTransaction(async (db) => {
    const { rows } = await db.query(
      `SELECT e.id AS event_id, e.title, to_char(e.respond_by, 'YYYY-MM-DD') AS respond_by, u.id AS user_id
         FROM events e
         JOIN users u ON u.status = 'actif'
        WHERE e.kind = 'prestation' AND e.status IN ('a_confirmer', 'confirme') AND e.respond_by IS NOT NULL
          AND now() >= (e.respond_by::timestamp AT TIME ZONE $1) - make_interval(hours => $2)
          AND now() < e.starts_at - make_interval(days => $3)
          AND NOT EXISTS (SELECT 1 FROM event_responses r WHERE r.event_id = e.id AND r.user_id = u.id)
          AND NOT EXISTS (SELECT 1 FROM event_reminders m WHERE m.event_id = e.id AND m.user_id = u.id
                            AND m.last_sent_at > now() - make_interval(hours => $4))`,
      // Une heure de marge : la tâche passe toutes les 15 minutes, la relance garde son heure d'un jour à l'autre
      [config.timeZone, REMINDER_START_HOURS, config.responseLockDays, REMINDER_EVERY_HOURS - 1]
    );
    for (const r of rows) {
      await notify(db, [{ id: r.user_id }], {
        type: "event.reminder",
        title: `Réponse attendue : ${r.title}`,
        body: `Merci d'indiquer si vous venez, avant le ${day(r.respond_by)}.`,
        link: `/agenda/${r.event_id}`,
        emailSubject: `[${organisation.shortName}] Réponse attendue : ${r.title}`,
        emailText: `Vous n'avez pas encore indiqué si vous venez à « ${r.title} ».\nMerci de répondre avant le ${day(r.respond_by)} :`,
      });
      await db.query(
        `INSERT INTO event_reminders (event_id, user_id, last_sent_at) VALUES ($1, $2, now())
         ON CONFLICT (event_id, user_id) DO UPDATE SET last_sent_at = now()`,
        [r.event_id, r.user_id]
      );
    }
    return rows.length;
  });

// Tâche périodique : relances vérifiées toutes les 15 minutes
const startReminderScheduler = () => {
  const tick = () =>
    sendReminders()
      .then(flushOutboxLater)
      .catch((err) => console.error("Relances de l'agenda :", err.message));
  const timer = setInterval(tick, 15 * 60 * 1000);
  timer.unref();
  tick();
};

module.exports = { notifyCreated, sendReminders, startReminderScheduler };
