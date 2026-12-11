-- Accompagnants des prestations : membres présents qui ne jouent pas (porter, filmer, distribuer…)
-- et invités extérieurs ajoutés par un membre (« Bob, ami d'Angèle »).
ALTER TABLE events ADD COLUMN accompanists_wanted SMALLINT CHECK (accompanists_wanted >= 0);

ALTER TABLE event_responses ADD COLUMN accompanies BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE event_responses ADD CONSTRAINT accompanies_without_pupitre
  CHECK (NOT accompanies OR (answer = 'present' AND pupitre IS NULL));

CREATE TABLE event_guests (
  id         SERIAL PRIMARY KEY,
  event_id   INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  added_by   INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX event_guests_event_idx ON event_guests (event_id);
