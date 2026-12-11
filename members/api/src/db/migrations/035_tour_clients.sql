-- Tour : clients des prestations (mairie, association, entreprise…) et leurs contacts, dont l'organisateur
-- qu'on appelle le jour J. Le bureau consulte ; la commission Tour (et l'admin du site) gère.
UPDATE commissions SET permissions = array_append(permissions, 'tour.read') WHERE NOT 'tour.read' = ANY(permissions);
UPDATE commissions SET permissions = array_append(permissions, 'tour.manage')
 WHERE key = 'tour' AND NOT 'tour.manage' = ANY(permissions);
UPDATE roles SET permissions = permissions || ARRAY['tour.read', 'tour.manage'] WHERE key = 'admin_site';

CREATE TABLE clients (
  id          SERIAL PRIMARY KEY,
  kind        TEXT NOT NULL CHECK (kind IN ('collectivite', 'association', 'entreprise', 'particulier', 'autre')),
  name        TEXT NOT NULL,
  address     TEXT,
  postal_code TEXT,
  city        TEXT,
  siret       TEXT,                               -- pour les devis et factures
  email       TEXT,
  phone       TEXT,
  notes       TEXT,
  archived    BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX clients_name_idx ON clients (lower(name));

CREATE TABLE client_contacts (
  id         SERIAL PRIMARY KEY,
  client_id  INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  role       TEXT,                                -- « Service animation », « Président »…
  email      TEXT,
  phone      TEXT,
  is_primary BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX client_contacts_client_idx ON client_contacts (client_id);

-- Une prestation a un client, et un contact de ce client comme organisateur sur place
ALTER TABLE events
  ADD COLUMN client_id         INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  ADD COLUMN client_contact_id INTEGER REFERENCES client_contacts(id) ON DELETE SET NULL;
CREATE INDEX events_client_idx ON events (client_id) WHERE client_id IS NOT NULL;
