/**
 * Notifications : toujours dans l'application (cloche), et par e-mail.
 * Les e-mails passent par la table outbox_emails :
 *  - en mode démo (ou sans SMTP configuré), ils y restent, consultables dans la boîte de démonstration ;
 *  - sinon ils sont envoyés juste après l'enregistrement (statut « envoye » ou « echec »).
 * Les notifications push s'ajouteront ici plus tard.
 */
const { config } = require("../config");
const { pool } = require("../db/pool");

const canSend = () => !config.demo.enabled && Boolean(config.smtp.host);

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
 * Enregistre une notification (et son e-mail) pour chaque destinataire, dans la transaction en cours.
 * `recipients` : [{ id, email }]
 */
const notify = async (db, recipients, { type, title, body, link, emailSubject, emailText }) => {
  const emailStatus = canSend() ? "en_attente" : "demo";
  for (const r of recipients) {
    await db.query("INSERT INTO notifications (user_id, type, title, body, link) VALUES ($1, $2, $3, $4, $5)", [
      r.id,
      type,
      title,
      body || null,
      link || null,
    ]);
    if (emailSubject) {
      const url = link ? `${config.frontendUrl}${link}` : config.frontendUrl;
      await db.query(
        "INSERT INTO outbox_emails (user_id, to_email, subject, body_text, status) VALUES ($1, $2, $3, $4, $5)",
        [r.id, r.email || null, emailSubject, `${emailText}\n\n${url}`, emailStatus]
      );
    }
  }
};

// Envoie les e-mails en attente (appelé après la validation de la transaction)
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

// Lancé en arrière-plan : la réponse à l'utilisateur n'attend pas l'envoi des e-mails
const flushOutboxLater = () => {
  setImmediate(() => flushOutbox().catch((err) => console.error("Envoi des e-mails :", err.message)));
};

module.exports = { notify, flushOutbox, flushOutboxLater };
