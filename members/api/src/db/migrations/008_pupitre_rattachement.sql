-- Pupitre de rattachement : sert tant que le membre n'a pas d'instrument principal attribué
-- (le pupitre de l'instrument principal reste prioritaire).
ALTER TABLE users ADD COLUMN pupitre TEXT CHECK (pupitre IN ('basse1', 'basse2', 'dobra', 'caixa', 'repinique'));
