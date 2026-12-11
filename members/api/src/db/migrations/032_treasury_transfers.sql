-- Virements internes entre comptes (courant -> livret, dépôt de la caisse à la banque…) :
-- ils déplacent de l'argent sans être ni recette ni dépense, et n'entrent donc pas dans le bilan.
CREATE TABLE treasury_transfers (
  id              SERIAL PRIMARY KEY,
  from_account_id INTEGER NOT NULL REFERENCES treasury_accounts(id),
  to_account_id   INTEGER NOT NULL REFERENCES treasury_accounts(id),
  amount          NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  day             DATE NOT NULL,
  label           TEXT NOT NULL,
  created_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (from_account_id <> to_account_id)
);
CREATE INDEX treasury_transfers_day_idx ON treasury_transfers (day);
