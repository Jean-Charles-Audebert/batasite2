/**
 * Chargé avant chaque fichier de test (package.json : --require) : les tests tournent avec le préréglage Batala,
 * sauf ceux qui choisissent eux-mêmes leur organisation (ORG_PRESET déjà fixé, ou test de configuration).
 */
if (!process.env.ORG_CONFIG_FILE) process.env.ORG_PRESET = process.env.ORG_PRESET || "batala";
