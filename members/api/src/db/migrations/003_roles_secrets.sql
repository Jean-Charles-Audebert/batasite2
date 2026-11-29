-- Rôles secrets : jamais montrés aux autres membres (badges, listes, écrans de gestion),
-- quel que soit le réglage du badge. Seuls les titulaires de ces rôles les voient.
-- Les actions de leurs titulaires restent tracées dans le journal comme celles de tout le monde.
ALTER TABLE roles ADD COLUMN is_secret BOOLEAN NOT NULL DEFAULT false;
UPDATE roles SET is_secret = true, badge_visible = false WHERE key = 'super_admin';
-- Un rôle secret ne peut pas avoir de badge visible
ALTER TABLE roles ADD CONSTRAINT secret_role_has_no_badge CHECK (NOT is_secret OR NOT badge_visible);
