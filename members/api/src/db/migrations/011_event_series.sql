-- Répétitions régulières : un modèle (jour de la semaine, horaires, lieu, période) génère une séance
-- par semaine. Chaque séance est un événement ordinaire, modifiable ou annulable à part.

CREATE TABLE event_series (
  id         SERIAL PRIMARY KEY,
  title      TEXT NOT NULL,
  weekday    SMALLINT NOT NULL CHECK (weekday BETWEEN 1 AND 7),   -- 1 = lundi … 7 = dimanche
  start_time TIME NOT NULL,
  end_time   TIME NOT NULL CHECK (end_time > start_time),
  venue_id   INTEGER REFERENCES venues(id),
  starts_on  DATE NOT NULL,
  ends_on    DATE NOT NULL CHECK (ends_on >= starts_on)
);

ALTER TABLE events ADD COLUMN series_id INTEGER REFERENCES event_series(id);
-- Thème facultatif d'une séance (« atelier chorée », « filage »…)
ALTER TABLE events ADD COLUMN theme TEXT;
CREATE INDEX events_series_idx ON events (series_id);
