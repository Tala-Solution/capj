// Crée (ou complète) les tables dans la base DATABASE_URL. Idempotent.
'use strict';
const { openDb } = require('../server/db');

(async () => {
  const db = openDb(process.env.DATABASE_URL);
  try {
    await db.migrate();
    const { rows } = await db.pool.query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema()");
    console.log(`Schéma à jour : ${rows[0].n} tables dans la base.`);
  } finally { await db.close(); }
})().catch((e) => { console.error('Échec de la migration :', e.message); process.exit(1); });
