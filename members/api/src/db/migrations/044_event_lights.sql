-- Lumières aux instruments pour une prestation : forcées à oui (true) ou non (false), ou automatiques (null) selon
-- l'heure du coucher du soleil au lieu de jeu
ALTER TABLE events ADD COLUMN instrument_lights BOOLEAN;
