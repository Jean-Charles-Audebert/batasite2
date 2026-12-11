-- Validation des défraiements par la trésorerie, et écritures rattachées à une prestation (solde par prestation).

-- Une écriture peut concerner une prestation : cachet, déplacements, défraiements…
ALTER TABLE treasury_entries ADD COLUMN event_id INTEGER REFERENCES events(id) ON DELETE SET NULL;
CREATE INDEX treasury_entries_event_idx ON treasury_entries (event_id) WHERE event_id IS NOT NULL;

-- Décision de la trésorerie ; une demande validée a sa dépense dans le tableau
ALTER TABLE expense_claims
  ADD COLUMN decided_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN decided_at    TIMESTAMPTZ,
  ADD COLUMN decision_note TEXT,
  ADD COLUMN entry_id      INTEGER UNIQUE REFERENCES treasury_entries(id) ON DELETE SET NULL;

-- Catégorie des dépenses de défraiement, utilisée par l'application
INSERT INTO treasury_categories (commission_id, label, kind, system_key)
SELECT (SELECT id FROM commissions WHERE key = 'tour'), 'Défraiements', 'depense', 'defraiements'
ON CONFLICT ((coalesce(commission_id, 0)), (lower(label))) DO UPDATE SET system_key = 'defraiements', kind = 'depense';
