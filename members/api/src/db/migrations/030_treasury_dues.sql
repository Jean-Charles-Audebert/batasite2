-- Cotisations payées -> recettes automatiques de la trésorerie.

-- Montant de la cotisation d'une saison : utilisé quand une cotisation est « payée » sans montant précisé
ALTER TABLE seasons ADD COLUMN dues_amount NUMERIC(8, 2) CHECK (dues_amount > 0);

-- Catégories utilisées par l'application elle-même (renommables, mais toujours retrouvées par leur clé)
ALTER TABLE treasury_categories ADD COLUMN system_key TEXT UNIQUE;
INSERT INTO treasury_categories (commission_id, label, kind, system_key)
SELECT (SELECT id FROM commissions WHERE key = 'tresorerie'), 'Cotisations', 'recette', 'cotisations'
ON CONFLICT ((coalesce(commission_id, 0)), (lower(label))) DO UPDATE SET system_key = 'cotisations', kind = 'recette';

-- Une recette par adhésion payée (ou partiellement payée), tenue à jour avec la cotisation
ALTER TABLE treasury_entries
  ADD COLUMN membership_user_id INTEGER,
  ADD COLUMN membership_season_id INTEGER,
  ADD FOREIGN KEY (membership_user_id, membership_season_id) REFERENCES memberships (user_id, season_id) ON DELETE SET NULL;
CREATE UNIQUE INDEX treasury_entries_membership_idx ON treasury_entries (membership_user_id, membership_season_id)
  WHERE membership_user_id IS NOT NULL;

-- Une recette de cotisation est réglée sans que le mode de paiement soit toujours connu : seule la date est exigée
ALTER TABLE treasury_entries DROP CONSTRAINT treasury_entries_check;
ALTER TABLE treasury_entries ADD CONSTRAINT treasury_entries_settled_check CHECK (status = 'prevue' OR paid_on IS NOT NULL);
