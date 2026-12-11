-- Comptes de l'association (compte courant, livret d'épargne, caisse, fonds dédié…) et leurs soldes.
-- Solde d'un compte à une date = solde d'ouverture (à opening_on) + recettes − dépenses réglées sur ce compte
-- à partir de cette date (+ virements internes, plus tard).
CREATE TABLE treasury_accounts (
  id              SERIAL PRIMARY KEY,
  label           TEXT NOT NULL UNIQUE,
  opening_balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  opening_on      DATE NOT NULL DEFAULT CURRENT_DATE,
  is_default      BOOLEAN NOT NULL DEFAULT false,   -- compte proposé par défaut (et pour les cotisations)
  archived        BOOLEAN NOT NULL DEFAULT false,
  CHECK (NOT (is_default AND archived))
);
CREATE UNIQUE INDEX treasury_accounts_one_default ON treasury_accounts (is_default) WHERE is_default;
INSERT INTO treasury_accounts (label, is_default) VALUES ('Compte courant', true);

-- Le règlement d'une écriture dit sur quel compte l'argent est entré ou sorti
ALTER TABLE treasury_entries ADD COLUMN account_id INTEGER REFERENCES treasury_accounts(id);
UPDATE treasury_entries SET account_id = (SELECT id FROM treasury_accounts WHERE is_default) WHERE status = 'reglee';
ALTER TABLE treasury_entries ADD CONSTRAINT treasury_entries_account_check CHECK (status = 'prevue' OR account_id IS NOT NULL);
CREATE INDEX treasury_entries_account_idx ON treasury_entries (account_id, paid_on);

-- Mode de paiement courant pour les abonnements et l'assurance
INSERT INTO payment_methods (label) VALUES ('Prélèvement') ON CONFLICT (label) DO NOTHING;
