-- Meneurs d'un événement : un membre de l'association, ou un nom libre
-- (répétition animée exceptionnellement par une personne extérieure).
CREATE TABLE event_leaders (
  id       SERIAL PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id  INTEGER REFERENCES users(id),
  name     TEXT,
  position SMALLINT NOT NULL DEFAULT 0,
  CHECK ((user_id IS NULL) <> (name IS NULL))
);
CREATE INDEX event_leaders_event_idx ON event_leaders (event_id);
CREATE UNIQUE INDEX event_leaders_one_user ON event_leaders (event_id, user_id) WHERE user_id IS NOT NULL;
