/**
 * Migrations versionnées : chaque fichier db/migrations/NNN_nom.sql est appliqué une seule fois,
 * dans l'ordre, chacun dans sa transaction. Les migrations appliquées sont notées dans schema_migrations.
 *
 * Utilisation : `npm run migrate` (également lancé au démarrage de l'API).
 */
const fs = require("fs");
const path = require("path");
const { pool } = require("./pool");
const { config } = require("../config");

const MIGRATIONS_DIR = path.join(__dirname, "migrations");

const migrate = async ({ log = console.log } = {}) => {
  const schema = config.db.schema;
  if (!/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error(`Nom de schéma invalide : ${schema}`);

  const client = await pool.connect();
  try {
    await client.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
    await client.query(`SET search_path TO ${schema}`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    const { rows } = await client.query("SELECT name FROM schema_migrations");
    const applied = new Set(rows.map((r) => r.name));
    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => /^\d{3}_[a-z0-9_]+\.sql$/.test(f))
      .sort();

    let count = 0;
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
        await client.query("COMMIT");
        log(`✓ Migration appliquée : ${file}`);
        count += 1;
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`Échec de la migration ${file} : ${err.message}`);
      }
    }
    if (count === 0) log("✓ Base à jour");
  } finally {
    client.release();
  }
};

// Lancement direct : node src/db/migrate.js
if (require.main === module) {
  migrate()
    .then(() => pool.end())
    .catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
}

module.exports = { migrate };
