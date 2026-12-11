-- Identité de l'association, imprimée sur les devis et les factures : une seule ligne, modifiable dans l'application
CREATE TABLE organization (
  id          BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  name        TEXT NOT NULL,
  address     TEXT,
  postal_code TEXT,
  city        TEXT,
  email       TEXT,
  phone       TEXT,
  website     TEXT,
  siret       TEXT,
  rna         TEXT,                 -- numéro au répertoire national des associations (W…)
  legal_notes TEXT,                 -- pied de page : forme juridique, TVA…
  quote_terms TEXT,                 -- conditions proposées sur chaque devis
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO organization (name, legal_notes, quote_terms) VALUES (
  'Mon association',
  'Association loi 1901 — TVA non applicable, article 293 B du CGI.',
  'Devis à retourner daté et signé, avec la mention « Bon pour accord ».'
);
