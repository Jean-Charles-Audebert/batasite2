-- Socle de l'application membres : membres, saisons, adhésions, rôles, commissions, journal.
-- Les instruments, réparations et matériel lumière arrivent dans les migrations suivantes.

-- ---------------------------------------------------------------- Membres
CREATE TABLE users (
  id                    SERIAL PRIMARY KEY,
  -- Connexion (NULL après suppression : plus de connexion possible)
  email                 TEXT UNIQUE,
  password_hash         TEXT,
  token_version         INTEGER NOT NULL DEFAULT 0,  -- incrémenté pour révoquer toutes les sessions
  password_reset_token  TEXT,
  password_reset_expires TIMESTAMPTZ,

  -- Identité (prénom et nom conservés même après suppression, pour l'historique)
  first_name            TEXT NOT NULL,
  last_name             TEXT NOT NULL,
  nickname              TEXT,
  avatar_path           TEXT,                         -- toujours visible ; initiales à défaut

  -- Coordonnées, chacune avec sa case de visibilité (visible par défaut)
  address               TEXT,
  address_public        BOOLEAN NOT NULL DEFAULT true,
  phone                 TEXT,
  phone_public          BOOLEAN NOT NULL DEFAULT true,
  contact_email         TEXT,
  contact_email_public  BOOLEAN NOT NULL DEFAULT true,
  costume_top_size      TEXT,
  costume_top_public    BOOLEAN NOT NULL DEFAULT true,
  costume_bottom_size   TEXT,
  costume_bottom_public BOOLEAN NOT NULL DEFAULT true,

  -- Anniversaire : jour et mois visibles par tous, année masquable
  birth_date            DATE,
  birth_year_public     BOOLEAN NOT NULL DEFAULT true,

  joined_year           INTEGER CHECK (joined_year BETWEEN 1990 AND 2100),
  status                TEXT NOT NULL DEFAULT 'actif' CHECK (status IN ('actif', 'ancien', 'supprime')),
  archived_at           TIMESTAMPTZ,
  deleted_at            TIMESTAMPTZ,
  onboarding_done       BOOLEAN NOT NULL DEFAULT false, -- écran « qui voit quoi » vu

  demo_persona          TEXT UNIQUE,                  -- profils de démonstration uniquement
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT deleted_is_anonymized CHECK (
    status <> 'supprime' OR (email IS NULL AND password_hash IS NULL AND phone IS NULL AND address IS NULL)
  )
);

CREATE INDEX users_status_idx ON users (status);

-- ---------------------------------------------------------------- Saisons et adhésions
CREATE TABLE seasons (
  id          SERIAL PRIMARY KEY,
  label       TEXT NOT NULL UNIQUE CHECK (label ~ '^\d{4}-\d{4}$'),  -- ex. 2026-2027
  start_date  DATE NOT NULL,
  end_date    DATE NOT NULL CHECK (end_date > start_date),
  is_current  BOOLEAN NOT NULL DEFAULT false
);
-- Une seule saison en cours
CREATE UNIQUE INDEX seasons_one_current ON seasons (is_current) WHERE is_current;

CREATE TABLE memberships (
  user_id          INTEGER NOT NULL REFERENCES users(id),
  season_id        INTEGER NOT NULL REFERENCES seasons(id),
  dues_status      TEXT NOT NULL DEFAULT 'non_payee' CHECK (dues_status IN ('payee', 'non_payee', 'partielle')),
  dues_amount_paid NUMERIC(8, 2),
  deposit_given    BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (user_id, season_id)
);

-- ---------------------------------------------------------------- Rôles
CREATE TABLE roles (
  id          SERIAL PRIMARY KEY,
  key         TEXT NOT NULL UNIQUE,
  label       TEXT NOT NULL,
  is_system   BOOLEAN NOT NULL DEFAULT false,   -- rôles système : non supprimables
  permissions TEXT[] NOT NULL DEFAULT '{}',
  badge_icon  TEXT,
  badge_color TEXT
);

CREATE TABLE user_roles (
  user_id INTEGER NOT NULL REFERENCES users(id),
  role_id INTEGER NOT NULL REFERENCES roles(id),
  PRIMARY KEY (user_id, role_id)
);

-- ---------------------------------------------------------------- Commissions
CREATE TABLE commissions (
  id          SERIAL PRIMARY KEY,
  key         TEXT NOT NULL UNIQUE,
  label       TEXT NOT NULL,
  position    INTEGER NOT NULL DEFAULT 0,
  permissions TEXT[] NOT NULL DEFAULT '{}',
  badge_icon  TEXT,
  badge_color TEXT
);

CREATE TABLE user_commissions (
  user_id       INTEGER NOT NULL REFERENCES users(id),
  commission_id INTEGER NOT NULL REFERENCES commissions(id),
  season_id     INTEGER NOT NULL REFERENCES seasons(id),
  level         TEXT NOT NULL CHECK (level IN ('elu', 'suppleant')),
  PRIMARY KEY (user_id, commission_id, season_id)
);
-- Au plus un élu par commission et par saison
CREATE UNIQUE INDEX user_commissions_one_elected
  ON user_commissions (commission_id, season_id) WHERE level = 'elu';

-- ---------------------------------------------------------------- Journal des modifications sensibles
CREATE TABLE audit_log (
  id          BIGSERIAL PRIMARY KEY,
  actor_id    INTEGER REFERENCES users(id),
  action      TEXT NOT NULL,
  target_type TEXT,
  target_id   INTEGER,
  details     JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_target_idx ON audit_log (target_type, target_id);

-- ---------------------------------------------------------------- Données de référence
-- Permissions :
--   members.read_private   voir champs masqués, cotisations, cautions
--   members.manage         fiches membres, invitations, archivage
--   members.delete         suppression définitive (anonymisation)
--   dues.manage            cotisations et cautions
--   seasons.manage         ouvrir / régler les saisons
--   roles.manage           rôles et commissions
--   instruments.read       consulter instruments, réparations, matériel lumière
--   instruments.manage     attributions, inventaire, matériel lumière, réparations
--   repairs.notify         recevoir les signalements
INSERT INTO roles (key, label, is_system, permissions, badge_icon, badge_color) VALUES
  ('admin_site', 'Admin du site', true,
   ARRAY['members.read_private','members.manage','members.delete','dues.manage','seasons.manage',
         'roles.manage','instruments.read','instruments.manage'],
   'shield', '#1f2937'),
  ('bureau', 'Bureau', true,
   ARRAY['members.read_private','members.manage','seasons.manage','roles.manage','instruments.read'],
   'star', '#b91c1c'),
  ('meneur', 'Meneur', true,
   ARRAY['members.read_private','instruments.read'],
   'baton', '#c2410c');

INSERT INTO commissions (key, label, position, permissions, badge_icon, badge_color) VALUES
  ('tresorerie',    'Trésorerie',    1, ARRAY['dues.manage'],                                                  'coins',    '#047857'),
  ('secretariat',   'Secrétariat',   2, ARRAY['members.manage'],                                               'pen',      '#1d4ed8'),
  ('tour',          'Tour',          3, ARRAY[]::TEXT[],                                                       'bus',      '#7c3aed'),
  ('evenement',     'Événement',     4, ARRAY[]::TEXT[],                                                       'calendar', '#db2777'),
  ('instru',        'Instru',        5, ARRAY['instruments.read','instruments.manage','repairs.notify'],       'drum',     '#b45309'),
  ('costume',       'Costume',       6, ARRAY[]::TEXT[],                                                       'shirt',    '#0e7490'),
  ('communication', 'Communication', 7, ARRAY[]::TEXT[],                                                       'megaphone','#4d7c0f');
