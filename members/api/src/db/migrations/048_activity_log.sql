-- Journal d'activité : connexions (réussies ou non), pages vues, erreurs de l'API et du navigateur.
-- Conservé ACTIVITY_RETENTION_DAYS jours (90 par défaut), puis effacé (voir activity/retention.js).
CREATE TABLE activity_log (
  id          BIGSERIAL PRIMARY KEY,
  kind        TEXT NOT NULL CHECK (kind IN ('connexion', 'echec', 'page', 'erreur')),
  user_id     INT REFERENCES users(id) ON DELETE SET NULL,
  path        TEXT,
  detail      JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX activity_log_kind_idx ON activity_log (kind, id DESC);
CREATE INDEX activity_log_user_idx ON activity_log (user_id, id DESC);
CREATE INDEX activity_log_created_idx ON activity_log (created_at);
