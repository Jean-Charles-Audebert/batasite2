-- Costume d'une prestation : le haut et le bas choisis dans les collections (pièces selon la variante de chacun) ;
-- les champs texte costume_top / costume_bottom restent pour une tenue hors collections.
ALTER TABLE events
  ADD COLUMN costume_top_collection_id    INTEGER REFERENCES costume_collections(id) ON DELETE SET NULL,
  ADD COLUMN costume_bottom_collection_id INTEGER REFERENCES costume_collections(id) ON DELETE SET NULL;
