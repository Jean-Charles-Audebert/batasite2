-- Prêts ponctuels de costumes : à un membre ou à quelqu'un d'extérieur, souvent pour un événement,
-- avec un motif et une date de retour prévue. Les pièces prêtées sortent du stock jusqu'au retour.
CREATE TABLE costume_loans (
  id               SERIAL PRIMARY KEY,
  borrower_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  borrower_name    TEXT,
  event_id         INTEGER REFERENCES events(id) ON DELETE SET NULL,
  reason           TEXT NOT NULL,
  lent_on          DATE NOT NULL DEFAULT CURRENT_DATE,
  due_on           DATE NOT NULL CHECK (due_on >= lent_on),
  returned_on      DATE CHECK (returned_on >= lent_on),
  created_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (borrower_user_id IS NOT NULL OR borrower_name IS NOT NULL)
);
CREATE INDEX costume_loans_open_idx ON costume_loans (due_on) WHERE returned_on IS NULL;

CREATE TABLE costume_loan_items (
  loan_id  INTEGER NOT NULL REFERENCES costume_loans(id) ON DELETE CASCADE,
  piece_id INTEGER NOT NULL REFERENCES costume_pieces(id),
  size     TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (loan_id, piece_id, size)
);
