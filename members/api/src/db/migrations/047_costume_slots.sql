-- Costumes simplifiés : une collection a des emplacements fixes, au plus une pièce par emplacement.
--   Femme : haut, bas ou tunique ; Homme : haut, bas. La pièce n'a plus de nom libre : il découle de l'emplacement.
-- Prestation : « Costume de pupitre » (chacun porte la dotation de son pupitre), ou le costume décrit en clair.

-- Plus de coupe mixte ni de pièce « unique » : la tunique est réservée à la coupe femme
UPDATE costume_pieces SET cut = 'femme' WHERE cut = 'mixte';
ALTER TABLE costume_pieces DROP CONSTRAINT costume_pieces_part_check;
UPDATE costume_pieces SET part = 'tunique' WHERE part = 'unique';
UPDATE costume_pieces SET part = 'haut' WHERE part = 'tunique' AND cut = 'homme';
UPDATE costume_outfits SET top_piece_id = single_piece_id, single_piece_id = NULL WHERE cut = 'homme' AND single_piece_id IS NOT NULL;

-- Pièces en double sur un même emplacement : chacune part dans sa propre collection « Collection – Pièce »
DO $$
DECLARE
  extra RECORD;
  target INTEGER;
BEGIN
  FOR extra IN
    SELECT p.id, p.name, c.name AS collection FROM costume_pieces p JOIN costume_collections c ON c.id = p.collection_id
     WHERE p.id <> (SELECT min(q.id) FROM costume_pieces q
                     WHERE q.collection_id = p.collection_id AND q.part = p.part AND q.cut = p.cut)
  LOOP
    INSERT INTO costume_collections (name) VALUES (left(extra.collection || ' – ' || extra.name, 80))
      ON CONFLICT (name) DO UPDATE SET updated_at = now() RETURNING id INTO target;
    UPDATE costume_pieces SET collection_id = target WHERE id = extra.id;
  END LOOP;
END $$;

DROP INDEX costume_pieces_unique_idx;
ALTER TABLE costume_pieces DROP COLUMN name;
ALTER TABLE costume_pieces DROP CONSTRAINT costume_pieces_cut_check;
ALTER TABLE costume_pieces ALTER COLUMN cut DROP DEFAULT;
ALTER TABLE costume_pieces ADD CONSTRAINT costume_pieces_slot_check
  CHECK ((cut = 'femme' AND part IN ('haut', 'bas', 'tunique')) OR (cut = 'homme' AND part IN ('haut', 'bas')));
-- Nom affiché, tiré de l'emplacement : « Haut femme », « Tunique femme »…
ALTER TABLE costume_pieces ADD COLUMN name TEXT GENERATED ALWAYS AS (
  CASE part WHEN 'haut' THEN 'Haut' WHEN 'bas' THEN 'Bas' ELSE 'Tunique' END || ' ' || cut) STORED;
CREATE UNIQUE INDEX costume_pieces_slot_idx ON costume_pieces (collection_id, part, cut);

-- Prestation : costume de pupitre, ou en clair
ALTER TABLE events ADD COLUMN costume_pupitre BOOLEAN NOT NULL DEFAULT false;
UPDATE events SET costume_pupitre = true WHERE costume_season_id IS NOT NULL;
ALTER TABLE events DROP COLUMN costume_season_id;
