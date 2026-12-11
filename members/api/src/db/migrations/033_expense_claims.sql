-- Défraiements : un membre qui a joué une prestation demande le remboursement d'un trajet (barème kilométrique
-- du véhicule) ou d'un frais (péage, parking, essence…), photos des justificatifs à l'appui.

-- Barème kilométrique par type de véhicule, réglé par la trésorerie
CREATE TABLE vehicle_types (
  id             SERIAL PRIMARY KEY,
  label          TEXT NOT NULL UNIQUE,
  rate_per_km    NUMERIC(6, 3) NOT NULL CHECK (rate_per_km > 0),
  min_passengers INTEGER CHECK (min_passengers > 0),   -- covoiturage : remboursé à partir de N personnes à bord
  archived       BOOLEAN NOT NULL DEFAULT false
);
INSERT INTO vehicle_types (label, rate_per_km, min_passengers) VALUES
  ('Voiture (covoiturage)', 0.25, 3),
  ('Camion des instruments', 0.35, NULL);

CREATE TABLE expense_claims (
  id              SERIAL PRIMARY KEY,
  event_id        INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind            TEXT NOT NULL CHECK (kind IN ('trajet', 'frais')),
  label           TEXT NOT NULL,
  vehicle_type_id INTEGER REFERENCES vehicle_types(id),
  distance_km     NUMERIC(7, 1) CHECK (distance_km > 0),   -- aller et retour
  passengers      INTEGER CHECK (passengers > 0),
  rate_per_km     NUMERIC(6, 3),                            -- barème au jour de la demande
  amount          NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  notes           TEXT,
  status          TEXT NOT NULL DEFAULT 'demandee' CHECK (status IN ('demandee', 'validee', 'refusee')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((kind = 'trajet') = (vehicle_type_id IS NOT NULL AND distance_km IS NOT NULL AND rate_per_km IS NOT NULL))
);
CREATE INDEX expense_claims_event_idx ON expense_claims (event_id);
CREATE INDEX expense_claims_user_idx ON expense_claims (user_id);

-- Les justificatifs d'une demande sont rangés avec ceux de la trésorerie : à la validation, ils suivront la dépense
ALTER TABLE treasury_attachments
  ALTER COLUMN entry_id DROP NOT NULL,
  ADD COLUMN claim_id INTEGER REFERENCES expense_claims(id) ON DELETE CASCADE,
  ADD CONSTRAINT treasury_attachments_owner_check CHECK (entry_id IS NOT NULL OR claim_id IS NOT NULL);
CREATE INDEX treasury_attachments_claim_idx ON treasury_attachments (claim_id);
