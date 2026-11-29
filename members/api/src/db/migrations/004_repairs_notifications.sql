-- Réparations (signalements), notifications dans l'application et e-mails sortants.

-- ---------------------------------------------------------------- Signalements / réparations
-- Statut : ouvert -> pris_en_charge -> resolu. Une réparation non résolue rend l'instrument « à réparer ».
CREATE TABLE repair_requests (
  id              SERIAL PRIMARY KEY,
  instrument_id   INTEGER NOT NULL REFERENCES instruments(id),
  reported_by     INTEGER NOT NULL REFERENCES users(id),
  type            TEXT NOT NULL CHECK (type IN ('peau', 'lumieres', 'autre')),
  checklist       JSONB NOT NULL DEFAULT '{}',   -- réponses au questionnaire (lumières)
  description     TEXT,
  status          TEXT NOT NULL DEFAULT 'ouvert' CHECK (status IN ('ouvert', 'pris_en_charge', 'resolu')),
  assignee_id     INTEGER REFERENCES users(id),  -- membre de la Com' Instru qui s'en occupe
  resolution_note TEXT,
  resolved_by     INTEGER REFERENCES users(id),
  resolved_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (status <> 'resolu' OR resolved_at IS NOT NULL),
  CHECK (status <> 'pris_en_charge' OR assignee_id IS NOT NULL)
);
CREATE INDEX repair_requests_open_idx ON repair_requests (instrument_id) WHERE status <> 'resolu';
CREATE INDEX repair_requests_assignee_idx ON repair_requests (assignee_id) WHERE status <> 'resolu';

-- ---------------------------------------------------------------- Notifications dans l'application
CREATE TABLE notifications (
  id         BIGSERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  type       TEXT NOT NULL,                  -- repair.new, repair.assigned…
  title      TEXT NOT NULL,
  body       TEXT,
  link       TEXT,                           -- chemin dans l'application, ex. /reparations/12
  read_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);

-- ---------------------------------------------------------------- E-mails sortants
-- Tous les e-mails passent par cette table. En démo, ils n'y restent que pour être consultés
-- (« boîte de réception de démonstration ») : rien n'est réellement envoyé.
CREATE TABLE outbox_emails (
  id         BIGSERIAL PRIMARY KEY,
  user_id    INTEGER REFERENCES users(id),
  to_email   TEXT,
  subject    TEXT NOT NULL,
  body_text  TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'en_attente' CHECK (status IN ('en_attente', 'envoye', 'demo', 'echec')),
  error      TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at    TIMESTAMPTZ
);
CREATE INDEX outbox_emails_user_idx ON outbox_emails (user_id, created_at DESC);
