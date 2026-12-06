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
  // Caps et backlog : chaque projet existant reçoit un « Cap 1 » à sa date cible, avec tous ses tickets.
  // La colonne « Plus tard » est remplacée par le backlog : ses tickets passent sans cap, dans la première colonne.
  ['2026-12-02-caps-et-backlog', `
    INSERT INTO caps (org_id, project_id, name, target_date)
      SELECT p.org_id, p.id, 'Cap 1', p.target_date FROM projects p
      WHERE NOT EXISTS (SELECT 1 FROM caps c WHERE c.project_id = p.id);
    UPDATE tickets t SET cap_id = (SELECT MIN(c.id) FROM caps c WHERE c.project_id = t.project_id) WHERE t.cap_id IS NULL;
    UPDATE tickets t SET cap_id = NULL, done_at = NULL,
      column_id = (SELECT c2.id FROM columns c2 WHERE c2.project_id = t.project_id AND c2.folded = 0 ORDER BY c2.position LIMIT 1)
      WHERE t.column_id IN (SELECT id FROM columns WHERE name = 'Plus tard' AND in_scope = 0)
        AND EXISTS (SELECT 1 FROM columns c3 WHERE c3.project_id = t.project_id AND c3.folded = 0);
    DELETE FROM columns c WHERE c.name = 'Plus tard' AND c.in_scope = 0
      AND NOT EXISTS (SELECT 1 FROM tickets t WHERE t.column_id = c.id);`],
  // Correctif : la date cible d'un projet ne suit plus le dernier cap. On lui rend sa date d'origine,
  // qui est celle de son premier cap créé (le « Cap 1 » posé à la création ou par la migration précédente).
  ['2026-12-02-date-cible-engagement', `
    UPDATE projects p SET target_date = c.target_date
      FROM (SELECT DISTINCT ON (project_id) project_id, target_date FROM caps ORDER BY project_id, id) c
      WHERE c.project_id = p.id;`],
  // Suppression de la colonne « Parking » : ses tickets passent au backlog (sans cap, première colonne),
  // puis la colonne est supprimée. Une colonne « Parking » renommée ou remise dans le périmètre est conservée.
  ['2026-12-02-suppression-parking', `
    UPDATE tickets t SET cap_id = NULL, done_at = NULL,
      column_id = (SELECT c2.id FROM columns c2 WHERE c2.project_id = t.project_id AND c2.folded = 0 ORDER BY c2.position LIMIT 1)
      WHERE t.column_id IN (SELECT id FROM columns WHERE name = 'Parking' AND in_scope = 0)
        AND EXISTS (SELECT 1 FROM columns c3 WHERE c3.project_id = t.project_id AND c3.folded = 0);
    DELETE FROM columns c WHERE c.name = 'Parking' AND c.in_scope = 0
      AND NOT EXISTS (SELECT 1 FROM tickets t WHERE t.column_id = c.id);`],
  // « Backlog » devient « Réserve » dans l'interface (3 décembre 2026) : les phrases des règles du jeu par défaut
  // sont mises à jour dans les projets existants ; un texte modifié par l'équipe n'est touché que sur ces phrases exactes.
  ['2026-12-03-backlog-devient-reserve', `
    UPDATE projects SET rules = replace(replace(replace(rules,
      'Sinon, il reste dans le backlog.', 'Sinon, il reste en réserve.'),
      'reste dans le backlog.', 'reste en réserve.'),
      '(il retourne au backlog).', '(il retourne en réserve).')
      WHERE rules LIKE '%backlog%';`],
  // Rattrapage : des colonnes repliées « Parking » ou « Plus tard » ont survécu aux migrations du 2 décembre
  // (celles-ci ne visaient que les colonnes hors périmètre). Toute colonne repliée portant ces noms est
  // supprimée ; ses éventuels tickets, même dans la corbeille, passent en réserve (sans cap, première colonne).
  ['2026-12-03-parking-restant', `
    UPDATE tickets t SET cap_id = NULL, done_at = NULL,
      column_id = (SELECT c2.id FROM columns c2 WHERE c2.project_id = t.project_id AND c2.folded = 0 ORDER BY c2.position LIMIT 1)
      WHERE t.column_id IN (SELECT id FROM columns WHERE name IN ('Parking', 'Plus tard') AND folded = 1)
        AND EXISTS (SELECT 1 FROM columns c3 WHERE c3.project_id = t.project_id AND c3.folded = 0);
    DELETE FROM columns c WHERE c.name IN ('Parking', 'Plus tard') AND c.folded = 1
      AND NOT EXISTS (SELECT 1 FROM tickets t WHERE t.column_id = c.id);`],
  // L'option « Repliée » disparaît des réglages : toutes les colonnes repliées redeviennent visibles sur le tableau.
  ['2026-12-04-colonnes-depliees', `UPDATE columns SET folded = 0 WHERE folded = 1;`],
  // La raison d'une décision passe en texte riche (HTML) : texte existant échappé, retours à la ligne conservés.
  ['2026-12-04-raison-decisions-html', `
    UPDATE decisions SET reason = '<p>' || replace(replace(replace(replace(reason, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), E'\\n', '<br>') || '</p>'
      WHERE reason <> '';`],
  // Grille du 6 décembre 2026 : plus d'essai, l'offre Démarrage (clé « demarrage ») devient gratuite et s'affiche « Gratuit ». Les organisations à l'essai, et celles dont
  // l'abonnement est terminé, passent sur l'offre Gratuit : plus de lecture seule ni de suppression programmée.
  ['2026-12-06-demarrage-gratuit', `
    ALTER TABLE orgs ALTER COLUMN plan SET DEFAULT 'demarrage';
    ALTER TABLE orgs ALTER COLUMN sub_status SET DEFAULT 'free';
    UPDATE orgs SET plan = 'demarrage', sub_status = 'free', cancel_at_period_end = 0, period_end = NULL, renewal_notice_for = NULL
      WHERE sub_status IN ('trial', 'ended');
    UPDATE orgs SET plan = 'demarrage' WHERE plan = 'essai';`],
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
