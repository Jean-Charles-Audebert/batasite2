-- Paiements des factures : chaque paiement est une recette réglée de la trésorerie, rattachée à sa facture
-- (et à la prestation facturée, pour le solde par prestation).
ALTER TABLE treasury_entries ADD COLUMN invoice_id INTEGER REFERENCES invoices(id);
CREATE INDEX treasury_entries_invoice_idx ON treasury_entries (invoice_id) WHERE invoice_id IS NOT NULL;

-- Catégorie des paiements de factures, utilisée par l'application
INSERT INTO treasury_categories (commission_id, label, kind, system_key)
SELECT (SELECT id FROM commissions WHERE key = 'tour'), 'Cachets de prestations', 'recette', 'cachets'
ON CONFLICT ((coalesce(commission_id, 0)), (lower(label))) DO UPDATE SET system_key = 'cachets', kind = 'recette';
