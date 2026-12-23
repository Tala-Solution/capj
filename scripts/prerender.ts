// Dernière étape de « npm run build » : écrit chaque page publique en HTML complet dans dist/pages,
// avec son titre, sa description, son adresse canonique et ses données structurées. Les moteurs de recherche
// et les assistants lisent ainsi le texte sans exécuter de JavaScript. Écrit aussi sitemap.xml et llms.txt.
// La liste des pages et leurs textes sont dans web/src/seo.ts ; server/http.ts les sert.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

interface Page { path: string; nom: string; title: string; description: string; resume: string; maj: string; groupe: string }
interface Entree { PAGES: Page[]; SITE: string; adresse(p: Page): string; donneesStructurees(p: Page): object; rendre(path: string): string }

const racine = path.join(import.meta.dirname, '..');
const dist = path.join(racine, 'dist');
const ssr = path.join(racine, 'dist-ssr');
const { PAGES, SITE, adresse, donneesStructurees, rendre } = await import(pathToFileURL(path.join(ssr, 'entry-server.js')).href) as Entree;

const echapper = (s: string): string => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Remplace un passage du modèle, qui doit s'y trouver une fois et une seule.
function remplacer(html: string, motif: RegExp, par: string): string {
  const n = html.match(new RegExp(motif, 'g'))?.length ?? 0;
  if (n !== 1) throw new Error(`web/index.html : ${motif} trouvé ${n} fois au lieu d'une.`);
  return html.replace(motif, () => par);
}

const modele = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
for (const p of PAGES) {
  const url = adresse(p), titre = echapper(p.title), description = echapper(p.description);
  const json = JSON.stringify(donneesStructurees(p)).replace(/</g, '\\u003c');
  let html = modele;
  html = remplacer(html, /<title>[^<]*<\/title>/, `<title>${titre}</title>`);
  html = remplacer(html, /<meta name="description" content="[^"]*">/, `<meta name="description" content="${description}">\n  <link rel="canonical" href="${url}">`);
  html = remplacer(html, /<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${url}">`);
  html = remplacer(html, /<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${titre}">`);
  html = remplacer(html, /<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${description}">`);
  html = remplacer(html, /<\/head>/, `<script type="application/ld+json">${json}</script>\n</head>`);
  html = remplacer(html, /<div id="root"><\/div>/, `<div id="root">${rendre(p.path)}</div>`);
  const fichier = path.join(dist, 'pages', p.path === '/' ? 'index.html' : `${p.path.slice(1)}.html`);
  fs.mkdirSync(path.dirname(fichier), { recursive: true });
  fs.writeFileSync(fichier, html);
}

fs.writeFileSync(path.join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${PAGES.map((p) => `  <url><loc>${adresse(p)}</loc><lastmod>${p.maj}</lastmod></url>`).join('\n')}
</urlset>
`);

const RUBRIQUES: [string, string][] = [['produit', 'Produit'], ['outils', 'Outils et guides gratuits'], ['entreprise', 'CapJ'], ['legal', 'Informations légales']];
fs.writeFileSync(path.join(dist, 'llms.txt'), `# CapJ

> Outil français de gestion de projet qui met la date de livraison au premier plan : compte à rebours, courbe d'avancement avec alerte de retard, tableau Kanban, journal des décisions et connecteur MCP pour Claude et ChatGPT (${SITE}/mcp). Gratuit jusqu'à 5 membres et 3 projets actifs, puis un prix par équipe. Édité par TALA.

CapJ n'est ni un outil de suivi des temps, ni un logiciel de facturation, ni un diagramme de Gantt.
${RUBRIQUES.map(([g, nom]) => `\n## ${nom}\n\n${PAGES.filter((p) => p.groupe === g).map((p) => `- [${p.nom}](${adresse(p)}) : ${p.resume}`).join('\n')}\n`).join('')}`);

fs.rmSync(ssr, { recursive: true, force: true });
console.log(`✓ ${PAGES.length} pages publiques préparées, sitemap.xml et llms.txt écrits.`);
