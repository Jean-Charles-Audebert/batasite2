-- Pupitres, types de matériel lumière et types de réparation viennent de la configuration de l'organisation
-- (config/organisation.js) : la base ne fige plus les valeurs propres à un ensemble.
ALTER TABLE instruments DROP CONSTRAINT IF EXISTS instruments_pupitre_check;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_pupitre_check;
ALTER TABLE event_responses DROP CONSTRAINT IF EXISTS event_responses_pupitre_check;
ALTER TABLE light_equipment DROP CONSTRAINT IF EXISTS light_equipment_type_check;
ALTER TABLE repair_requests DROP CONSTRAINT IF EXISTS repair_requests_type_check;
