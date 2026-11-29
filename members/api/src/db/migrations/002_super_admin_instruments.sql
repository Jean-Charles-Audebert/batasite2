-- Rôle Super admin, badges masquables, instruments et attributions.

-- ---------------------------------------------------------------- Super admin
-- '*' = toutes les permissions, y compris celles ajoutées plus tard.
ALTER TABLE roles ADD COLUMN badge_visible BOOLEAN NOT NULL DEFAULT true;

INSERT INTO roles (key, label, is_system, permissions, badge_icon, badge_color, badge_visible)
VALUES ('super_admin', 'Super admin', true, ARRAY['*'], 'crown', '#111827', false);

-- ---------------------------------------------------------------- Instruments
CREATE TABLE instruments (
  id             SERIAL PRIMARY KEY,
  code           TEXT NOT NULL UNIQUE,                 -- B1-01, B2-05, 2B-03, CC-09, R-11, R-perso01…
  pupitre        TEXT NOT NULL CHECK (pupitre IN ('basse1', 'basse2', 'dobra', 'caixa', 'repinique')),
  is_personal    BOOLEAN NOT NULL DEFAULT false,       -- instrument personnel d'un membre
  weight_kg      NUMERIC(4, 1),
  has_sticker    BOOLEAN NOT NULL DEFAULT false,
  has_light      BOOLEAN NOT NULL DEFAULT false,
  observation    TEXT,
  out_of_service BOOLEAN NOT NULL DEFAULT false,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Attributions avec historique : une attribution est « en cours » tant que end_date est vide.
-- Le statut dispo / attribué n'est jamais stocké : il se déduit de ces lignes.
CREATE TABLE instrument_assignments (
  id            SERIAL PRIMARY KEY,
  instrument_id INTEGER NOT NULL REFERENCES instruments(id),
  user_id       INTEGER NOT NULL REFERENCES users(id),
  is_primary    BOOLEAN NOT NULL DEFAULT false,
  start_date    DATE NOT NULL DEFAULT CURRENT_DATE,
  end_date      DATE,
  CHECK (end_date IS NULL OR end_date >= start_date)
);
-- Un instrument a au plus une attribution en cours
CREATE UNIQUE INDEX assignments_one_current_per_instrument
  ON instrument_assignments (instrument_id) WHERE end_date IS NULL;
-- Un membre a au plus un instrument principal en cours (il détermine son pupitre)
CREATE UNIQUE INDEX assignments_one_primary_per_user
  ON instrument_assignments (user_id) WHERE end_date IS NULL AND is_primary;
CREATE INDEX assignments_user_idx ON instrument_assignments (user_id);
