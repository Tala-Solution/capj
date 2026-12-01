// Accès PostgreSQL (bibliothèque « pg »).
// - Requêtes écrites avec des « ? » convertis en $1, $2… (paramètres toujours échappés par le pilote).
// - Transactions : tx(async () => …) ; toutes les requêtes lancées dedans passent par la même connexion
//   grâce à AsyncLocalStorage, sans avoir à transmettre le client partout.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { AsyncLocalStorage } = require('node:async_hooks');
const pg = require('pg');

// Types renvoyés par PostgreSQL → valeurs JavaScript simples.
pg.types.setTypeParser(20, (v) => Number(v));                       // BIGINT (COUNT, horodatages en ms)
pg.types.setTypeParser(1700, (v) => Number(v));                     // NUMERIC (montants)
pg.types.setTypeParser(1082, (v) => v);                             // DATE → 'AAAA-MM-JJ'
pg.types.setTypeParser(1184, (v) => new Date(v).toISOString());     // TIMESTAMPTZ → ISO 8601 (UTC)

const SCHEMA = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');

// Modifications ponctuelles des données : chacune ne s'exécute qu'une fois par base
// (son nom est noté dans la table schema_migrations).
const MIGRATIONS = [
  ['2026-12-01-theme-clair-par-defaut', `
    ALTER TABLE users ALTER COLUMN theme SET DEFAULT 'clair';
    UPDATE users SET theme = 'clair' WHERE theme = 'auto';`],
];

function toPg(sql) { let i = 0; return sql.replace(/\?/g, () => `$${++i}`); }

function openDb(connectionString) {
  if (!connectionString) throw new Error('DATABASE_URL manquant : copiez .env.example vers .env et renseignez la connexion PostgreSQL.');
  const pool = new pg.Pool({ connectionString, max: 10 });
  const als = new AsyncLocalStorage();
  const exec = (sql, params) => (als.getStore() || pool).query(toPg(sql), params);

  const db = {
    pool,
    async one(sql, ...params) { return (await exec(sql, params)).rows[0] || null; },
    async all(sql, ...params) { return (await exec(sql, params)).rows; },
    // INSERT : renvoie l'identifiant créé (RETURNING ajouté automatiquement).
    async run(sql, ...params) {
      const isInsert = /^\s*insert/i.test(sql) && !/returning/i.test(sql);
      const r = await exec(isInsert ? `${sql} RETURNING *` : sql, params);
      return { changes: r.rowCount, lastInsertRowid: r.rows[0]?.id };
    },
    async tx(fn) {
      if (als.getStore()) return fn(); // déjà dans une transaction
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await als.run(client, fn);
        await client.query('COMMIT');
        return result;
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally { client.release(); }
    },
    async migrate() {
      await pool.query(SCHEMA);
      await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
      for (const [name, sql] of MIGRATIONS) {
        await db.tx(async () => {
          const done = await db.one('SELECT 1 AS ok FROM schema_migrations WHERE name = ?', name);
          if (done) return;
          await exec(sql);
          await exec('INSERT INTO schema_migrations (name) VALUES (?)', [name]);
        });
      }
    },
    // Tests uniquement : vide toutes les tables.
    async reset() {
      await pool.query(`DO $$ DECLARE t text; BEGIN
        FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = current_schema() LOOP
          EXECUTE format('DROP TABLE IF EXISTS %I CASCADE', t);
        END LOOP; END $$;`);
      await db.migrate();
    },
    close() { return pool.end(); },
  };
  return db;
}

module.exports = { openDb };
