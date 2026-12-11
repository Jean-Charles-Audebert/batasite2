-- Devis du Tour : un client, un objet (la prestation proposée), des lignes chiffrées, un statut et des relances datées.
-- Brouillon -> envoyé (date d'envoi, validité) -> accepté ou refusé ; un devis envoyé dont la validité est passée
-- est « expiré » à l'affichage. Le numéro (D-2027-0001) est donné à la création, par année.
CREATE TABLE quotes (
  id          SERIAL PRIMARY KEY,
  number      TEXT NOT NULL UNIQUE,
  client_id   INTEGER NOT NULL REFERENCES clients(id),
  contact_id  INTEGER REFERENCES client_contacts(id) ON DELETE SET NULL,
  event_id    INTEGER REFERENCES events(id) ON DELETE SET NULL,   -- prestation concernée, si elle est déjà à l'agenda
  title       TEXT NOT NULL,
  event_day   DATE,                                               -- date prévue de la prestation
  place       TEXT,
  status      TEXT NOT NULL DEFAULT 'brouillon' CHECK (status IN ('brouillon', 'envoye', 'accepte', 'refuse')),
  issued_on   DATE,
  valid_until DATE,
  decided_on  DATE,
  notes       TEXT,                                               -- conditions, précisions pour le client
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (status = 'brouillon' OR issued_on IS NOT NULL),
  CHECK (valid_until IS NULL OR issued_on IS NULL OR valid_until >= issued_on)
);
CREATE INDEX quotes_client_idx ON quotes (client_id);

CREATE TABLE quote_lines (
  id         SERIAL PRIMARY KEY,
  quote_id   INTEGER NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  position   INTEGER NOT NULL,
  label      TEXT NOT NULL,
  quantity   NUMERIC(8, 2) NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0)
);
CREATE INDEX quote_lines_quote_idx ON quote_lines (quote_id, position);

-- Relances : à faire à une date, puis faites (par qui, quand)
CREATE TABLE quote_reminders (
  id       SERIAL PRIMARY KEY,
  quote_id INTEGER NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  due_on   DATE NOT NULL,
  note     TEXT,
  done_at  TIMESTAMPTZ,
  done_by  INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX quote_reminders_due_idx ON quote_reminders (due_on) WHERE done_at IS NULL;
