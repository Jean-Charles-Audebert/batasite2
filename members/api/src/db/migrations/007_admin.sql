-- Administration : invitations et mots de passe oubliés, rôles personnalisés.

-- Le jeton envoyé par e-mail n'est jamais stocké en clair (password_reset_token = empreinte SHA-256).
-- Son usage est précisé pour adapter l'écran : invitation (premier mot de passe) ou réinitialisation.
ALTER TABLE users ADD COLUMN token_purpose TEXT CHECK (token_purpose IN ('invitation', 'reinitialisation'));
CREATE UNIQUE INDEX users_reset_token_idx ON users (password_reset_token) WHERE password_reset_token IS NOT NULL;

-- Adresse de connexion insensible à la casse
CREATE UNIQUE INDEX users_email_lower_idx ON users (lower(email)) WHERE email IS NOT NULL;
