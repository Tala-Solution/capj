// Import de tickets depuis un fichier JSON dans un projet existant (base DATABASE_URL).
// Usage : npm run tickets:import -- data/mon-fichier.json [--auteur email@exemple.fr] [--essai]
//
// Format du fichier :
// {
//   "projet": "Nom du projet",                 // nom exact (majuscules indifférentes)
//   "colonne": "À faire",                      // facultatif : première colonne du tableau par défaut
//   "tickets": [
//     { "titre": "…", "description": "<p>…</p>", "type": "Bug", "domaine": "Front", "taille": "S" }
//   ]
// }
// - Un ticket dont le titre existe déjà dans le projet est ignoré : on peut relancer l'import sans doublon.
// - Type et domaine sont reliés à ceux du projet s'ils existent (sinon laissés vides, avec un avertissement).
// - --essai affiche ce qui serait créé sans rien écrire.
import fs from 'node:fs';
import { openDb } from '../server/db.ts';

interface TicketIn { titre: string; description?: string; type?: string; domaine?: string; taille?: string }
interface FileIn { projet: string; colonne?: string; tickets: TicketIn[] }

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const authorEmail = args.includes('--auteur') ? args[args.indexOf('--auteur') + 1] : undefined;
const dryRun = args.includes('--essai');
if (!file) {
  console.error('Usage : npm run tickets:import -- <fichier.json> [--auteur email] [--essai]');
  process.exit(1);
}
const data = JSON.parse(fs.readFileSync(file, 'utf8')) as FileIn;
if (!data.projet || !Array.isArray(data.tickets)) {
  console.error('Fichier invalide : il faut « projet » et une liste « tickets ».');
  process.exit(1);
}

const db = openDb(process.env.DATABASE_URL);
const norm = (s: string) => s.trim().toLocaleLowerCase('fr');
try {
  await db.migrate();
  const projects = await db.all<{ id: number; org_id: number; name: string; org: string }>(
    'SELECT p.id, p.org_id, p.name, o.name AS org FROM projects p JOIN orgs o ON o.id = p.org_id WHERE lower(p.name) = lower(?) AND p.deleted_at IS NULL', data.projet.trim());
  if (projects.length !== 1) {
    const all = await db.all<{ name: string }>('SELECT name FROM projects WHERE deleted_at IS NULL ORDER BY name');
    throw new Error(projects.length
      ? `Plusieurs projets s'appellent « ${data.projet} » (${projects.map((p) => p.org).join(', ')}).`
      : `Projet « ${data.projet} » introuvable. Projets existants : ${all.map((p) => p.name).join(', ') || 'aucun'}.`);
  }
  const p = projects[0];

  const author = authorEmail
    ? await db.one<{ id: number; name: string }>('SELECT u.id, u.name FROM users u JOIN members m ON m.user_id = u.id AND m.org_id = ? WHERE lower(u.email) = lower(?)', p.org_id, authorEmail)
    : await db.one<{ id: number; name: string }>("SELECT u.id, u.name FROM users u JOIN members m ON m.user_id = u.id WHERE m.org_id = ? AND m.role = 'admin' ORDER BY m.joined_at LIMIT 1", p.org_id);
  if (!author) throw new Error(authorEmail ? `${authorEmail} n'est pas membre de l'organisation « ${p.org} ».` : 'Aucun administrateur trouvé pour ce projet.');

  const columns = await db.all<{ id: number; name: string; folded: number; is_done: number }>('SELECT id, name, folded, is_done FROM columns WHERE project_id = ? ORDER BY position', p.id);
  const column = data.colonne ? columns.find((c) => norm(c.name) === norm(data.colonne!)) : columns.find((c) => !c.folded);
  if (!column) throw new Error(`Colonne « ${data.colonne ?? 'première colonne'} » introuvable. Colonnes : ${columns.map((c) => c.name).join(', ')}.`);
  const types = await db.all<{ id: number; name: string }>('SELECT id, name FROM ticket_types WHERE project_id = ?', p.id);
  const domains = await db.all<{ id: number; name: string }>('SELECT id, name FROM domains WHERE project_id = ?', p.id);
  const existing = new Set((await db.all<{ title: string }>('SELECT title FROM tickets WHERE project_id = ? AND deleted_at IS NULL', p.id)).map((t) => norm(t.title)));

  console.log(`Projet « ${p.name} » (${p.org}) · colonne « ${column.name} » · auteur ${author.name}${dryRun ? ' · ESSAI (rien n\'est écrit)' : ''}`);
  const warnings = new Set<string>();
  let created = 0, skipped = 0;
  await db.tx(async () => {
    for (const t of data.tickets) {
      const title = String(t.titre ?? '').trim();
      if (!title) { warnings.add('Un ticket sans titre a été ignoré.'); continue; }
      if (title.length > 160) throw new Error(`Titre trop long (160 caractères maximum) : « ${title.slice(0, 60)}… »`);
      if (existing.has(norm(title))) { skipped++; console.log(`  = déjà présent : ${title}`); continue; }
      const type = t.type ? types.find((x) => norm(x.name) === norm(t.type!)) : undefined;
      if (t.type && !type) warnings.add(`Type « ${t.type} » absent du projet (types : ${types.map((x) => x.name).join(', ') || 'aucun'}).`);
      const domain = t.domaine ? domains.find((x) => norm(x.name) === norm(t.domaine!)) : undefined;
      if (t.domaine && !domain) warnings.add(`Domaine « ${t.domaine} » absent du projet (domaines : ${domains.map((x) => x.name).join(', ') || 'aucun'}).`);
      const size = t.taille && ['S', 'M', 'L'].includes(t.taille.toUpperCase()) ? t.taille.toUpperCase() : null;
      console.log(`  + ${title}${type ? ` [${type.name}]` : ''}${domain ? ` (${domain.name})` : ''}`);
      created++;
      existing.add(norm(title));
      if (dryRun) continue;
      const pos = (await db.one<{ p: number }>('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM tickets WHERE column_id = ?', column.id))?.p ?? 1;
      const r = await db.run('INSERT INTO tickets (org_id, project_id, column_id, title, domain_id, type_id, size, assignee_id, author_id, description, position, done_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
        p.org_id, p.id, column.id, title, domain?.id ?? null, type?.id ?? null, size, null, author.id, (t.description ?? '').slice(0, 200_000), pos,
        column.is_done ? new Date().toISOString() : null);
      await db.run('INSERT INTO history (org_id, ticket_id, user_id, field, old_value, new_value) VALUES (?,?,?,?,?,?)', p.org_id, Number(r.lastInsertRowid), author.id, 'création', null, title);
    }
  });
  warnings.forEach((w) => console.warn(`  ! ${w}`));
  console.log(`${dryRun ? 'À créer' : 'Créés'} : ${created} · déjà présents : ${skipped}.${dryRun ? '' : ' Rechargez le tableau dans le navigateur.'}`);
} catch (e) {
  console.error('Import impossible :', e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await db.close();
}
