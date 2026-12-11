-- Statuts d'une prestation : à confirmer (dispos demandées), confirmée, annulée, sans suite
ALTER TABLE events DROP CONSTRAINT events_status_check;
ALTER TABLE events ADD CONSTRAINT events_status_check CHECK (status IN ('a_confirmer', 'confirme', 'annule', 'sans_suite'));

-- Détails pratiques, surtout pour les prestations. Tout est visible des membres (cachet compris),
-- sauf les notes du bureau, réservées aux meneurs et au bureau.
ALTER TABLE events
  ADD COLUMN meeting_time   TIME,           -- rendez-vous sur place
  ADD COLUMN departure_time TIME,           -- départ (covoiturage)
  ADD COLUMN fee_amount     NUMERIC(8, 2) CHECK (fee_amount >= 0),
  ADD COLUMN fee_note       TEXT,           -- cachet en clair : « au chapeau », « défraiement »…
  ADD COLUMN costume_top    TEXT,
  ADD COLUMN costume_bottom TEXT,
  ADD COLUMN meal           TEXT,
  ADD COLUMN drinks         TEXT,
  ADD COLUMN practical_info TEXT,
  ADD COLUMN bureau_notes   TEXT;
