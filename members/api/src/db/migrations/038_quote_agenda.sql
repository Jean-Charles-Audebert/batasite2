-- Décision d'un devis reportée dans l'agenda : statut de la prestation avant la décision (NULL si elle a été créée
-- par l'acceptation) et statut posé, pour pouvoir annuler la décision sans écraser une modification faite depuis.
ALTER TABLE quotes
  ADD COLUMN event_status_before TEXT,
  ADD COLUMN event_status_set TEXT;
