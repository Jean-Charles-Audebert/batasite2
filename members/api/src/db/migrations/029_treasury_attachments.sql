-- Justificatifs des écritures (factures, tickets, reçus) : photos ré-encodées ou PDF.
-- Stockés dans la base pour être compris dans ses sauvegardes, comme les écritures elles-mêmes.
CREATE TABLE treasury_attachments (
  id          SERIAL PRIMARY KEY,
  entry_id    INTEGER NOT NULL REFERENCES treasury_entries(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  mime        TEXT NOT NULL CHECK (mime IN ('image/webp', 'application/pdf')),
  size        INTEGER NOT NULL,
  content     BYTEA NOT NULL,
  uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX treasury_attachments_entry_idx ON treasury_attachments (entry_id);
