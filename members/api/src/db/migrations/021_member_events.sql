-- Événements proposés par les membres (repas, sortie…) : mêmes réponses, sans verrou ni statistiques
ALTER TABLE events DROP CONSTRAINT events_kind_check;
ALTER TABLE events ADD CONSTRAINT events_kind_check CHECK (kind IN ('repetition', 'prestation', 'autre', 'membre'));
