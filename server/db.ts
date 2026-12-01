// Accès PostgreSQL (bibliothèque « pg »).
// - Requêtes écrites avec des « ? » convertis en $1, $2… (paramètres toujours échappés par le pilote).
// - Transactions : tx(async () => …) ; toutes les requêtes lancées dedans passent par la même connexion
//   grâce à AsyncLocalStorage, sans avoir à transmettre le client partout.
import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';
import type { Pool, PoolClient } from 'pg';

// Types renvoyés par PostgreSQL → valeurs JavaScript simples.
pg.types.setTypeParser(20, (v: string) => Number(v));                     // BIGINT (COUNT, horodatages en ms)
pg.types.setTypeParser(1700, (v: string) => Number(v));                   // NUMERIC (montants)
pg.types.setTypeParser(1082, (v: string) => v);                           // DATE → 'AAAA-MM-JJ'
pg.types.setTypeParser(1184, (v: string) => new Date(v).toISOString());   // TIMESTAMPTZ → ISO 8601 (UTC)

const SCHEMA = fs.readFileSync(path.join(import.meta.dirname, '..', 'db', 'schema.sql'), 'utf8');

// Modifications ponctuelles des données : chacune ne s'exécute qu'une fois par base
// (son nom est noté dans la table schema_migrations).
const MIGRATIONS: [name: string, sql: string][] = [
  ['2026-12-01-theme-clair-par-defaut', `
    ALTER TABLE users ALTER COLUMN theme SET DEFAULT 'clair';
    UPDATE users SET theme = 'clair' WHERE theme = 'auto';`],
  // « Notes » devient « Description » (HTML) : le texte existant est échappé et ses retours à la ligne conservés.
  ['2026-12-01-notes-vers-description', `
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'tickets' AND column_name = 'notes') THEN
        ALTER TABLE tickets RENAME COLUMN notes TO description;
        UPDATE tickets SET description = '<p>' || replace(replace(replace(replace(description, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), E'\\n', '<br>') || '</p>'
          WHERE description <> '';
      END IF;
    END $$;`],
];

export type Param = string | number | boolean | null | undefined | Buffer;
// Ligne renvoyée par une requête quand aucun type précis n'est donné.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

export interface Db {
  pool: Pool;
  one<T = Row>(sql: string, ...params: Param[]): Promise<T | null>;
  all<T = Row>(sql: string, ...params: Param[]): Promise<T[]>;
  run(sql: string, ...params: Param[]): Promise<{ changes: number; lastInsertRowid: number }>;
  tx<T>(fn: () => Promise<T>): Promise<T>;
  migrate(): Promise<void>;
  reset(): Promise<void>;
  close(): Promise<void>;
}

const toPg = (sql: string): string => { let i = 0; return sql.replace(/\?/g, () => `$${++i}`); };

export function openDb(connectionString: string | undefined): Db {
  if (!connectionString) throw new Error('DATABASE_URL manquant : copiez .env.example vers .env et renseignez la connexion PostgreSQL.');
  const pool = new pg.Pool({ connectionString, max: 10 });
  const als = new AsyncLocalStorage<PoolClient>();
  // Requête sur la connexion de la transaction en cours, sinon sur le pool.
  const exec = (sql: string, params?: Param[]) => {
    const client = als.getStore();
    return client ? client.query(toPg(sql), params) : pool.query(toPg(sql), params);
  };

  const db: Db = {
    pool,
    async one<T = Row>(sql: string, ...params: Param[]) { return ((await exec(sql, params)).rows[0] as T | undefined) ?? null; },
    async all<T = Row>(sql: string, ...params: Param[]) { return (await exec(sql, params)).rows as T[]; },
    // INSERT : renvoie l'identifiant créé (RETURNING ajouté automatiquement).
    async run(sql: string, ...params: Param[]) {
      const isInsert = /^\s*insert/i.test(sql) && !/returning/i.test(sql);
      const r = await exec(isInsert ? `${sql} RETURNING *` : sql, params);
      return { changes: r.rowCount ?? 0, lastInsertRowid: Number(r.rows[0]?.id) };
    },
    async tx<T>(fn: () => Promise<T>): Promise<T> {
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
          if (await db.one('SELECT 1 AS ok FROM schema_migrations WHERE name = ?', name)) return;
          await exec(sql);
          await exec('INSERT INTO schema_migrations (name) VALUES (?)', [name]);
        });
      }
    },
    // Tests uniquement : supprime toutes les tables puis recrée le schéma.
    async reset() {
      await pool.query(`DO $$ DECLARE t text; BEGIN
        FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = current_schema() LOOP
          EXECUTE format('DROP TABLE IF EXISTS %I CASCADE', t);
        END LOOP; END $$;`);
      await db.migrate();
    },
    close: () => pool.end(),
  };
  return db;
}
