-- Costumes : le stock ne connaît plus les pupitres. Une pièce est un haut, un bas ou une pièce unique (tunique,
-- robe : elle remplace haut et bas), en coupe femme, homme ou mixte. Chaque saison, la dotation fixe pour chaque
-- pupitre et chaque coupe le haut et le bas (ou la pièce unique), pris dans n'importe quelles collections.

-- Coupe portée par le membre, pour l'habiller avec la dotation de son pupitre
ALTER TABLE users ADD COLUMN costume_cut TEXT CHECK (costume_cut IN ('femme', 'homme'));

-- Coupe des pièces, devinée des anciennes variantes ; le reste de la variante rejoint le nom
ALTER TABLE costume_pieces ADD COLUMN cut TEXT NOT NULL DEFAULT 'mixte' CHECK (cut IN ('femme', 'homme', 'mixte'));
UPDATE costume_pieces
   SET cut = CASE WHEN variant ~* '(femme|fille)' THEN 'femme' WHEN variant ~* '(homme|garçon|garcon)' THEN 'homme' ELSE 'mixte' END,
       name = CASE WHEN variant IS NULL THEN name ELSE left(name || ' (' || variant || ')', 60) END;
DROP INDEX costume_pieces_unique_idx;
ALTER TABLE costume_pieces DROP COLUMN variant;
CREATE UNIQUE INDEX costume_pieces_unique_idx ON costume_pieces (collection_id, lower(name), cut);

-- Plus d'accessoires : les anciens deviennent des pièces uniques
ALTER TABLE costume_pieces DROP CONSTRAINT costume_pieces_part_check;
UPDATE costume_pieces SET part = 'unique' WHERE part = 'accessoire';
ALTER TABLE costume_pieces ADD CONSTRAINT costume_pieces_part_check CHECK (part IN ('haut', 'bas', 'unique'));

-- Dotation d'une saison : pour un pupitre et une coupe, haut et bas, ou pièce unique
CREATE TABLE costume_outfits (
  season_id       INTEGER NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  pupitre         TEXT NOT NULL,
  cut             TEXT NOT NULL CHECK (cut IN ('femme', 'homme')),
  top_piece_id    INTEGER REFERENCES costume_pieces(id),
  bottom_piece_id INTEGER REFERENCES costume_pieces(id),
  single_piece_id INTEGER REFERENCES costume_pieces(id),
  PRIMARY KEY (season_id, pupitre, cut),
  CHECK (single_piece_id IS NULL OR (top_piece_id IS NULL AND bottom_piece_id IS NULL))
);

-- Costume d'une prestation : la dotation d'une saison (chacun porte celle de son pupitre), ou du texte libre
ALTER TABLE events ADD COLUMN costume_season_id INTEGER REFERENCES seasons(id) ON DELETE SET NULL;
ALTER TABLE events DROP COLUMN costume_top_collection_id, DROP COLUMN costume_bottom_collection_id;
