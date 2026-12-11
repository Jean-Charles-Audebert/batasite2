-- Relances de réponse : dernière relance envoyée à un membre pour une prestation (une toutes les 24 h au plus)
CREATE TABLE event_reminders (
  event_id     INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id      INTEGER NOT NULL REFERENCES users(id),
  last_sent_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (event_id, user_id)
);
