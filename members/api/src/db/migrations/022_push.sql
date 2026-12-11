-- Notifications push (Web Push) : un abonnement par appareil où le membre les a activées
CREATE TABLE push_subscriptions (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint   TEXT NOT NULL UNIQUE,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  device     TEXT,                              -- navigateur et système, pour s'y retrouver
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX push_subscriptions_user_idx ON push_subscriptions (user_id);

-- Clés VAPID de l'application, créées au premier besoin si elles ne sont pas fournies par l'environnement
CREATE TABLE push_keys (
  id          SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  public_key  TEXT NOT NULL,
  private_key TEXT NOT NULL
);

-- Une notification part en push une seule fois, après la validation de la transaction qui l'a créée
ALTER TABLE notifications ADD COLUMN push_sent_at TIMESTAMPTZ;
UPDATE notifications SET push_sent_at = created_at;
CREATE INDEX notifications_push_pending_idx ON notifications (created_at) WHERE push_sent_at IS NULL;
