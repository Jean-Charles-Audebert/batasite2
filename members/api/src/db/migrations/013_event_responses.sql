-- Réponses aux événements : explicites, aucune présence par défaut (c'est un engagement du joueur).
-- pupitre : celui joué pour cet événement (par défaut celui du membre), seulement pour une présence.
CREATE TABLE event_responses (
  event_id   INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  answer     TEXT NOT NULL CHECK (answer IN ('present', 'absent')),
  pupitre    TEXT CHECK (pupitre IN ('basse1', 'basse2', 'dobra', 'caixa', 'repinique')),
  comment    TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id),
  CHECK (answer = 'present' OR pupitre IS NULL)
);
CREATE INDEX event_responses_user_idx ON event_responses (user_id);
