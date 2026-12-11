-- Lien d'abonnement personnel à l'agenda : seule l'empreinte SHA-256 du jeton est stockée
ALTER TABLE users ADD COLUMN calendar_token_hash TEXT;
CREATE UNIQUE INDEX users_calendar_token_idx ON users (calendar_token_hash) WHERE calendar_token_hash IS NOT NULL;
