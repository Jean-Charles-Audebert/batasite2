-- Agenda : lieux habituels et événements de l'association (répétitions, prestations, autres).

CREATE TABLE venues (
  id       SERIAL PRIMARY KEY,
  name     TEXT NOT NULL UNIQUE,
  address  TEXT,
  archived BOOLEAN NOT NULL DEFAULT false      -- n'est plus proposé, mais reste sur les événements passés
);

CREATE TABLE events (
  id          SERIAL PRIMARY KEY,
  kind        TEXT NOT NULL CHECK (kind IN ('repetition', 'prestation', 'autre')),
  title       TEXT NOT NULL,
  starts_at   TIMESTAMPTZ NOT NULL,
  ends_at     TIMESTAMPTZ,
  venue_id    INTEGER REFERENCES venues(id),
  place       TEXT,                            -- lieu ponctuel, hors de la liste des lieux habituels
  description TEXT,
  status      TEXT NOT NULL DEFAULT 'confirme' CHECK (status IN ('confirme', 'annule')),
  created_by  INTEGER REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR ends_at > starts_at),
  CHECK (venue_id IS NULL OR place IS NULL)
);
CREATE INDEX events_starts_at_idx ON events (starts_at);

-- Créer et modifier les événements : meneurs, bureau (toutes les commissions) et admin du site
UPDATE roles SET permissions = array_append(permissions, 'events.manage') WHERE key IN ('meneur', 'admin_site');
UPDATE commissions SET permissions = array_append(permissions, 'events.manage');
