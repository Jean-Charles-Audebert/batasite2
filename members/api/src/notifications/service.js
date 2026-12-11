/**
 * Notifications : toujours dans l'application (cloche), et par e-mail selon la préférence du membre :
 *   si_non_lu (par défaut) : e-mail seulement si la notification n'est pas lue dans le délai (2 h)
 *   toujours               : e-mail immédiat
 *   jamais                 : application uniquement
 *
 * Les e-mails passent par la table outbox_emails :
 *  - « differe »   : en attente du délai ; annulé (« annule ») si la notification est lue entre-temps ;
 *  - « demo »      : mode démo ou SMTP absent, jamais envoyé, visible dans la boîte de démonstration ;
 *  - « en_attente » -> « envoye » / « echec » : envoi réel.
 * Les notifications push (push.js) partent juste après, sur les appareils où le membre les a activées.
 */
const { config } = require("../config");
const { pool } = require("../db/pool");
const { flushPush } = require("./push");

const EMAIL_DELAY_MINUTES = Number(process.env.NOTIFY_EMAIL_DELAY_MINUTES) || 120;
const EMAIL_PREFERENCES = Object.freeze(["si_non_lu", "toujours", "jamais"]);

const canSend = () => !config.demo.enabled && Boolean(config.smtp.host);
const readyStatus = () => (canSend() ? "en_attente" : "demo");

let transporter;
const getTransporter = () => {
  if (!transporter) {
    const nodemailer = require("nodemailer");
    transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    });
  }
  return transporter;
};

/**
 * Enregistre une notification (et, selon la préférence, son e-mail) pour chaque destinataire,
 * dans la transaction en cours. `recipients` : [{ id }]
 */
const notify = async (db, recipients, { type, title, body, link, emailSubject, emailText }) => {
  if (!recipients.length) return;
  const { rows: prefs } = await db.query("SELECT id, email, notify_email FROM users WHERE id = ANY($1)", [
    recipients.map((r) => r.id),
  ]);
  for (const user of prefs) {
    const { rows } = await db.query(
      "INSERT INTO notifications (user_id, type, title, body, link) VALUES ($1, $2, $3, $4, $5) RETURNING id",
      [user.id, type, title, body || null, link || null]
    );
    if (!emailSubject || user.notify_email === "jamais") continue;

    const url = link ? `${config.frontendUrl}${link}` : config.frontendUrl;
    const deferred = user.notify_email === "si_non_lu";
    await db.query(
      `INSERT INTO outbox_emails (user_id, to_email, subject, body_text, status, notification_id, scheduled_at)
       VALUES ($1, $2, $3, $4, $5, $6, ${deferred ? `now() + interval '${EMAIL_DELAY_MINUTES} minutes'` : "NULL"})`,
      [user.id, user.email, emailSubject, `${emailText}\n\n${url}`, deferred ? "differe" : readyStatus(), rows[0].id]
    );
  }
};

/**
 * E-mails différés arrivés à échéance : annulés si la notification a été lue, sinon prêts à partir.
 * Retourne le nombre d'e-mails libérés.
 */
const releaseDeferred = async () => {
  await pool.query(
    `UPDATE outbox_emails o SET status = 'annule'
       FROM notifications n
      WHERE o.status = 'differe' AND o.notification_id = n.id AND n.read_at IS NOT NULL`
  );
  const { rowCount } = await pool.query(
    "UPDATE outbox_emails SET status = $1 WHERE status = 'differe' AND scheduled_at <= now()",
    [readyStatus()]
  );
  return rowCount;
};

// Envoie les e-mails prêts (hors démo)
const flushOutbox = async () => {
  if (!canSend()) return;
  const { rows } = await pool.query(
    "SELECT id, to_email, subject, body_text FROM outbox_emails WHERE status = 'en_attente' ORDER BY id LIMIT 50"
  );
  for (const mail of rows) {
    if (!mail.to_email) {
      await pool.query("UPDATE outbox_emails SET status = 'echec', error = 'adresse manquante' WHERE id = $1", [mail.id]);
      continue;
    }
    try {
      await getTransporter().sendMail({
        from: config.smtp.from,
        to: mail.to_email,
        subject: mail.subject,
        text: mail.body_text,
      });
      await pool.query("UPDATE outbox_emails SET status = 'envoye', sent_at = now() WHERE id = $1", [mail.id]);
    } catch (err) {
      await pool.query("UPDATE outbox_emails SET status = 'echec', error = $2 WHERE id = $1", [
        mail.id,
        String(err.message).slice(0, 500),
      ]);
    }
  }
};

// Lancé en arrière-plan, une fois la transaction validée : la réponse n'attend ni le push ni les e-mails
const flushOutboxLater = () => {
  setImmediate(() => {
    flushPush().catch((err) => console.error("Envoi des push :", err.message));
    flushOutbox().catch((err) => console.error("Envoi des e-mails :", err.message));
  });
};

// Tâche périodique (toutes les 5 minutes) : e-mails différés, push restés en attente, puis envoi
const startEmailScheduler = () => {
  const tick = () =>
    releaseDeferred()
      .then(flushPush)
      .then(flushOutbox)
      .catch((err) => console.error("E-mails différés :", err.message));
  const timer = setInterval(tick, 5 * 60 * 1000);
  timer.unref();
  tick();
};

module.exports = {
  EMAIL_PREFERENCES,
  EMAIL_DELAY_MINUTES,
  notify,
  releaseDeferred,
  flushOutbox,
  flushOutboxLater,
  startEmailScheduler,
};
