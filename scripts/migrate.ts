// Crée (ou complète) les tables dans la base DATABASE_URL. Idempotent.
import { openDb } from '../server/db.ts';

const db = openDb(process.env.DATABASE_URL);
try {
  await db.migrate();
  const r = await db.one<{ n: number }>('SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema()');
  console.log(`Schéma à jour : ${r?.n ?? 0} tables dans la base.`);
} catch (e) {
  console.error('Échec de la migration :', e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await db.close();
}
