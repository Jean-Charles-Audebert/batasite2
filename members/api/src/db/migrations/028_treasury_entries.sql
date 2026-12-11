-- Écritures de la trésorerie : une recette ou une dépense, d'abord « prévue » (date prévue),
-- puis « réglée » une fois le règlement enregistré (date et mode de paiement).
-- Une écriture compte dans l'exercice de sa date de règlement, à défaut de sa date prévue.
CREATE TABLE treasury_entries (
  id                SERIAL PRIMARY KEY,
  kind              TEXT NOT NULL CHECK (kind IN ('recette', 'depense')),
  label             TEXT NOT NULL,
  amount            NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  commission_id     INTEGER REFERENCES commissions(id) ON DELETE SET NULL,
  category_id       INTEGER REFERENCES treasury_categories(id),
  due_on            DATE NOT NULL,
  status            TEXT NOT NULL DEFAULT 'prevue' CHECK (status IN ('prevue', 'reglee')),
  paid_on           DATE,
  payment_method_id INTEGER REFERENCES payment_methods(id),
  reference         TEXT,                       -- n° de chèque, de virement…
  notes             TEXT,
  created_by        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (status = 'prevue' OR (paid_on IS NOT NULL AND payment_method_id IS NOT NULL))
);
CREATE INDEX treasury_entries_day_idx ON treasury_entries ((coalesce(paid_on, due_on)));
