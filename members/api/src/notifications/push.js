/**
 * Notifications push (Web Push, clés VAPID) sur les appareils où le membre les a activées.
 * Elles doublent la cloche de l'application ; l'e-mail suit toujours la préférence du membre
 * (par défaut, seulement si la notification n'est pas lue sous 2 h).
 *
 * Les clés VAPID viennent de VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY, sinon sont créées une fois et gardées en base.
 * Les notifications sont envoyées après la validation de leur transaction (colonne push_sent_at) ;
 * un abonnement expiré (404, 410) est supprimé.
 */
const webpush = require("web-push");
const { config } = require("../config");
const { pool } = require("../db/pool");

const MAX_AGE_MINUTES = 60; // une notification plus ancienne n'est plus envoyée en push
const TTL_SECONDS = 24 * 3600;

let keys;
const vapidKeys = async () => {
  if (keys) return keys;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    keys = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
    return keys;
  }
  const generated = webpush.generateVAPIDKeys();
  await pool.query("INSERT INTO push_keys (public_key, private_key) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING", [
    generated.publicKey,
    generated.privateKey,
  ]);
  const { rows } = await pool.query("SELECT public_key, private_key FROM push_keys WHERE id = 1");
  keys = { publicKey: rows[0].public_key, privateKey: rows[0].private_key };
  return keys;
};

// Contact demandé par les services de push : adresse du site (https) ou e-mail
const subject = () =>
  process.env.VAPID_SUBJECT || (config.frontendUrl.startsWith("https://") ? config.frontendUrl : "mailto:webmaster@example.org");

const publicKey = async () => (await vapidKeys()).publicKey;

const subscribe = async (userId, { endpoint, keys: { p256dh, auth } }, device) => {
  await pool.query(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, device) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
                                          device = EXCLUDED.device`,
    [userId, endpoint, p256dh, auth, device]
  );
};

const unsubscribe = (userId, endpoint) => pool.query("DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2", [userId, endpoint]);

const devicesOf = async (userId) => {
  const { rows } = await pool.query("SELECT endpoint, device, created_at FROM push_subscriptions WHERE user_id = $1 ORDER BY created_at", [
    userId,
  ]);
  return rows.map((r) => ({ endpoint: r.endpoint, device: r.device, createdAt: r.created_at }));
};

// Envoie un message à tous les appareils d'un membre ; retourne le nombre d'envois réussis
const sendToUser = async (userId, message) => {
  const { rows } = await pool.query("SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1", [userId]);
  if (!rows.length) return 0;
  const { publicKey: pub, privateKey } = await vapidKeys();
  let sent = 0;
  for (const s of rows) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message), {
        TTL: TTL_SECONDS,
        vapidDetails: { subject: subject(), publicKey: pub, privateKey },
      });
      sent += 1;
    } catch (err) {
      console.error("Push :", err.statusCode || err.message, err.body || "");
      if (err.statusCode === 404 || err.statusCode === 410) await pool.query("DELETE FROM push_subscriptions WHERE id = $1", [s.id]);
    }
  }
  return sent;
};

// Notifications récentes pas encore envoyées en push : marquées d'abord (pas de doublon), puis envoyées
const flushPush = async () => {
  const { rows } = await pool.query(
    `UPDATE notifications SET push_sent_at = now()
      WHERE push_sent_at IS NULL AND created_at > now() - make_interval(mins => $1)
      RETURNING id, user_id, title, body, link`,
    [MAX_AGE_MINUTES]
  );
  for (const n of rows) {
    await sendToUser(n.user_id, { title: n.title, body: n.body || "", link: n.link || "/notifications", tag: `notification-${n.id}` });
  }
  return rows.length;
};

module.exports = { publicKey, subscribe, unsubscribe, devicesOf, sendToUser, flushPush };
