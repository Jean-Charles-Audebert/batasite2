-- Costumes : collections (tenues), leurs pièces par variante, et le stock de chaque pièce par taille
UPDATE commissions SET permissions = array_append(permissions, 'costumes.manage')
 WHERE key = 'costume' AND NOT 'costumes.manage' = ANY(permissions);

CREATE TABLE costume_collections (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  description TEXT,
  photo_path  TEXT,
  retired     BOOLEAN NOT NULL DEFAULT false,   -- plus portée : gardée pour l'historique
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Une pièce : haut, bas ou accessoire ; variante facultative (« Filles », « Garçons »…), sinon pour tous
CREATE TABLE costume_pieces (
  id            SERIAL PRIMARY KEY,
  collection_id INTEGER NOT NULL REFERENCES costume_collections(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  part          TEXT NOT NULL CHECK (part IN ('haut', 'bas', 'accessoire')),
  variant       TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX costume_pieces_unique_idx ON costume_pieces (collection_id, lower(name), lower(coalesce(variant, '')));

CREATE TABLE costume_stock (
  piece_id INTEGER NOT NULL REFERENCES costume_pieces(id) ON DELETE CASCADE,
  size     TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity >= 0),
  PRIMARY KEY (piece_id, size)
);
