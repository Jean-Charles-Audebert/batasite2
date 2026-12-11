-- Kilomètres des défraiements : les membres ne les saisissent plus. Le bureau fixe sur la prestation la distance
-- aller-retour entre le point de covoiturage et le lieu ; à défaut (ou pour corriger), la trésorerie fixe les km
-- de la demande. La trésorerie peut aussi établir une demande pour un membre en dehors de toute prestation.
ALTER TABLE events ADD COLUMN trip_km NUMERIC(7, 1) CHECK (trip_km > 0);

ALTER TABLE expense_claims
  ALTER COLUMN event_id DROP NOT NULL,
  ALTER COLUMN amount DROP NOT NULL,
  ADD COLUMN km_by_treasury BOOLEAN NOT NULL DEFAULT false,   -- km fixés par la trésorerie : ils priment sur la prestation
  ADD COLUMN created_by INTEGER REFERENCES users(id) ON DELETE SET NULL;

-- Un trajet peut attendre ses km (et donc son montant) ; une demande traitée a toujours un montant
DO $$
DECLARE name TEXT;
BEGIN
  SELECT conname INTO name FROM pg_constraint
   WHERE conrelid = 'expense_claims'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%vehicle_type_id%';
  EXECUTE format('ALTER TABLE expense_claims DROP CONSTRAINT %I', name);
END $$;
ALTER TABLE expense_claims
  ADD CONSTRAINT expense_claims_trip_check CHECK ((kind = 'trajet') = (vehicle_type_id IS NOT NULL AND rate_per_km IS NOT NULL)),
  ADD CONSTRAINT expense_claims_distance_check CHECK (kind = 'trajet' OR distance_km IS NULL),
  ADD CONSTRAINT expense_claims_amount_known_check CHECK (amount IS NOT NULL OR (kind = 'trajet' AND distance_km IS NULL)),
  ADD CONSTRAINT expense_claims_decided_amount_check CHECK (status = 'demandee' OR amount IS NOT NULL);
