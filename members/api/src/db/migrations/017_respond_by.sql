-- Date limite de réponse d'une prestation, fixée par le bureau (« réponse avant le … »).
-- Les relances de notification s'appuient sur elle.
ALTER TABLE events ADD COLUMN respond_by DATE;
