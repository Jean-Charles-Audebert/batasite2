-- Matériel lumière : batteries, modules de commande, câbles, et leurs prêts aux membres.
-- Statut affiché : « prêté » si un prêt est en cours, « hors service », sinon « en stock » (jamais stocké).

CREATE TABLE light_equipment (
  id             SERIAL PRIMARY KEY,
  code           TEXT NOT NULL UNIQUE,
  type           TEXT NOT NULL CHECK (type IN ('batterie', 'module_commande', 'cable_batterie_module', 'cable_module_led')),
  observation    TEXT,
  out_of_service BOOLEAN NOT NULL DEFAULT false,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE light_loans (
  id            SERIAL PRIMARY KEY,
  equipment_id  INTEGER NOT NULL REFERENCES light_equipment(id),
  user_id       INTEGER NOT NULL REFERENCES users(id),
  instrument_id INTEGER REFERENCES instruments(id),   -- instrument sur lequel il est monté (facultatif)
  start_date    DATE NOT NULL DEFAULT CURRENT_DATE,
  end_date      DATE,
  CHECK (end_date IS NULL OR end_date >= start_date)
);
-- Un équipement a au plus un prêt en cours
CREATE UNIQUE INDEX light_loans_one_current ON light_loans (equipment_id) WHERE end_date IS NULL;
CREATE INDEX light_loans_user_idx ON light_loans (user_id) WHERE end_date IS NULL;
