-- Avoirs : une facture émise ne disparaît pas, elle s'annule par un avoir numéroté (A-2027-0001, suite sans trou
-- par année) qui la reprend pour son montant total. Comme la facture, l'avoir est définitif.
CREATE TABLE credit_notes (
  id         SERIAL PRIMARY KEY,
  number     TEXT NOT NULL UNIQUE,
  invoice_id INTEGER NOT NULL UNIQUE REFERENCES invoices(id),
  issued_on  DATE NOT NULL DEFAULT CURRENT_DATE,
  reason     TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER credit_notes_no_delete BEFORE DELETE ON credit_notes FOR EACH ROW EXECUTE FUNCTION invoices_are_final();
CREATE TRIGGER credit_notes_fixed_content BEFORE UPDATE OF number, invoice_id, issued_on, reason ON credit_notes
  FOR EACH ROW EXECUTE FUNCTION invoices_are_final();

-- Factures déjà annulées : leur avoir, dans l'ordre d'annulation
INSERT INTO credit_notes (number, invoice_id, issued_on, reason)
SELECT 'A-' || y || '-' || lpad(row_number() OVER (PARTITION BY y ORDER BY cancelled_at, id)::text, 4, '0'), id, d, cancel_reason
  FROM (SELECT id, cancel_reason, cancelled_at, coalesce(cancelled_at::date, CURRENT_DATE) AS d,
               extract(year FROM coalesce(cancelled_at, now()))::int AS y
          FROM invoices WHERE status = 'annulee') c;
