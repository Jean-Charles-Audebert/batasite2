-- Factures du Tour : établies à partir d'un devis accepté, dont elles copient les lignes. Le numéro (F-2027-0001)
-- est donné à l'émission et ne se libère jamais : une facture ne se supprime pas, elle s'annule (avec un motif)
-- et l'on en émet une nouvelle.
CREATE TABLE invoices (
  id            SERIAL PRIMARY KEY,
  number        TEXT NOT NULL UNIQUE,
  quote_id      INTEGER REFERENCES quotes(id),
  client_id     INTEGER NOT NULL REFERENCES clients(id),
  contact_id    INTEGER REFERENCES client_contacts(id) ON DELETE SET NULL,
  event_id      INTEGER REFERENCES events(id) ON DELETE SET NULL,
  title         TEXT NOT NULL,
  event_day     DATE,
  place         TEXT,
  notes         TEXT,
  issued_on     DATE NOT NULL DEFAULT CURRENT_DATE,
  due_on        DATE NOT NULL,
  status        TEXT NOT NULL DEFAULT 'emise' CHECK (status IN ('emise', 'annulee')),
  cancel_reason TEXT,
  cancelled_at  TIMESTAMPTZ,
  created_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (due_on >= issued_on),
  CHECK (status = 'emise' OR cancel_reason IS NOT NULL)
);
CREATE INDEX invoices_client_idx ON invoices (client_id);
-- Une seule facture en cours par devis
CREATE UNIQUE INDEX invoices_quote_once ON invoices (quote_id) WHERE status = 'emise';

CREATE TABLE invoice_lines (
  id         SERIAL PRIMARY KEY,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  position   INTEGER NOT NULL,
  label      TEXT NOT NULL,
  quantity   NUMERIC(8, 2) NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0)
);
CREATE INDEX invoice_lines_invoice_idx ON invoice_lines (invoice_id, position);

-- Conditions de règlement imprimées sur les factures (délai, moyens de paiement, coordonnées bancaires, pénalités)
ALTER TABLE organization ADD COLUMN invoice_terms TEXT, ADD COLUMN payment_days INTEGER NOT NULL DEFAULT 30 CHECK (payment_days BETWEEN 0 AND 120);
UPDATE organization SET invoice_terms =
  'Paiement par virement ou par chèque à l''ordre de l''association. Pas d''escompte pour paiement anticipé.';
