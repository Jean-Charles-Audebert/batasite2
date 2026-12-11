-- Trésorerie : tout le bureau (membres des commissions) consulte, la commission Trésorerie gère.
UPDATE commissions SET permissions = array_append(permissions, 'treasury.read') WHERE NOT 'treasury.read' = ANY(permissions);
UPDATE commissions SET permissions = array_append(permissions, 'treasury.manage')
 WHERE key = 'tresorerie' AND NOT 'treasury.manage' = ANY(permissions);

-- L'admin du site gère tout : la trésorerie, et aussi les costumes (oubliés en 023)
UPDATE roles SET permissions = permissions || ARRAY['costumes.manage', 'treasury.read', 'treasury.manage'] WHERE key = 'admin_site';

-- Catégories d'écritures, rangées par commission (aucune commission : catégorie générale)
CREATE TABLE treasury_categories (
  id            SERIAL PRIMARY KEY,
  commission_id INTEGER REFERENCES commissions(id) ON DELETE SET NULL,
  label         TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('recette', 'depense', 'les_deux')),
  archived      BOOLEAN NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX treasury_categories_unique_idx ON treasury_categories (coalesce(commission_id, 0), lower(label));

-- Modes de paiement (les plus courants, modifiables)
CREATE TABLE payment_methods (
  id       SERIAL PRIMARY KEY,
  label    TEXT NOT NULL UNIQUE,
  archived BOOLEAN NOT NULL DEFAULT false
);
INSERT INTO payment_methods (label) VALUES ('Virement'), ('Chèque'), ('Espèces'), ('Carte bancaire'), ('Paiement en ligne');
