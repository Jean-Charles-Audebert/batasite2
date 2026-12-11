-- Logistique des prestations : point de covoiturage, parking, camion pour les instruments et son chauffeur
ALTER TABLE events
  ADD COLUMN carpool_point   TEXT,
  ADD COLUMN parking         TEXT,
  ADD COLUMN truck           BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN truck_driver_id INTEGER REFERENCES users(id),
  ADD CONSTRAINT truck_driver_needs_truck CHECK (truck OR truck_driver_id IS NULL);

-- Programme d'une prestation : passages successifs, en statique ou en déambulation
CREATE TABLE event_sets (
  id         SERIAL PRIMARY KEY,
  event_id   INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  start_time TIME NOT NULL,
  end_time   TIME,
  kind       TEXT NOT NULL CHECK (kind IN ('statique', 'deambulation')),
  place      TEXT,
  CHECK (end_time IS NULL OR end_time > start_time)
);
CREATE INDEX event_sets_event_idx ON event_sets (event_id);
