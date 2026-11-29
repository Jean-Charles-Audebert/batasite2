const { Pool } = require("pg");
const { config } = require("../config");

// Toutes les requêtes travaillent dans le schéma de l'appli membres
const pool = new Pool({
  host: config.db.host,
  port: config.db.port,
  database: config.db.database,
  user: config.db.user,
  password: config.db.password,
  options: `-c search_path=${config.db.schema}`,
  max: 10,
});

// Exécute une fonction dans une transaction (COMMIT ou ROLLBACK automatique)
const withTransaction = async (fn) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
};

module.exports = { pool, withTransaction };
