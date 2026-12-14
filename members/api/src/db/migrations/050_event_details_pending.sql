-- Prestation créée par l'acceptation d'un devis : heure par défaut (14 h) et détails à compléter dans l'agenda.
-- Le drapeau tombe à la première modification de la prestation.
ALTER TABLE events ADD COLUMN details_pending BOOLEAN NOT NULL DEFAULT false;
