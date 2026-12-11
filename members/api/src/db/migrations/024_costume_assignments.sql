-- Attributions de costumes : une pièce, dans une taille, confiée à un membre pour une saison.
-- Tant qu'elle n'est pas rendue, elle sort du stock disponible (même si la saison est finie).
CREATE TABLE costume_assignments (
  id          SERIAL PRIMARY KEY,
  piece_id    INTEGER NOT NULL REFERENCES costume_pieces(id),
  size        TEXT NOT NULL,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  season_id   INTEGER NOT NULL REFERENCES seasons(id),
  assigned_on DATE NOT NULL DEFAULT CURRENT_DATE,
  returned_on DATE CHECK (returned_on >= assigned_on),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Un membre n'a qu'un exemplaire en cours de chaque pièce
CREATE UNIQUE INDEX costume_assignments_one_out_idx ON costume_assignments (piece_id, user_id) WHERE returned_on IS NULL;
CREATE INDEX costume_assignments_user_idx ON costume_assignments (user_id);
