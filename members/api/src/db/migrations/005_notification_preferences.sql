-- Préférences de notification et e-mails différés.
--   si_non_lu : notification dans l'application, puis e-mail si elle n'est pas lue sous 2 h (par défaut)
--   toujours  : notification dans l'application et e-mail immédiat
--   jamais    : notification dans l'application uniquement
-- (les notifications push s'ajouteront plus tard)
ALTER TABLE users
  ADD COLUMN notify_email TEXT NOT NULL DEFAULT 'si_non_lu'
  CHECK (notify_email IN ('si_non_lu', 'toujours', 'jamais'));

-- Un e-mail différé est rattaché à sa notification : il est annulé si elle est lue à temps.
ALTER TABLE outbox_emails
  ADD COLUMN notification_id BIGINT REFERENCES notifications(id) ON DELETE CASCADE,
  ADD COLUMN scheduled_at TIMESTAMPTZ;

ALTER TABLE outbox_emails DROP CONSTRAINT outbox_emails_status_check;
ALTER TABLE outbox_emails ADD CONSTRAINT outbox_emails_status_check
  CHECK (status IN ('differe', 'annule', 'en_attente', 'envoye', 'demo', 'echec'));

CREATE INDEX outbox_emails_deferred_idx ON outbox_emails (scheduled_at) WHERE status = 'differe';
