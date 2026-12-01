// « npm run dev » : recompile l'interface React à chaque modification (vite build --watch)
// et relance le serveur Node quand son code change. Une seule adresse : http://localhost:3000
// Les deux processus sont lancés directement avec Node (sans interpréteur de commandes),
// ce qui fonctionne aussi quand Node est installé dans un dossier contenant des espaces.
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');

// Dépendances manquantes (par exemple après une mise à jour qui en ajoute une) : on s'arrête avec un message clair,
// sinon la compilation échoue et l'ancienne interface reste affichée sans qu'on s'en rende compte.
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
const missing = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })
  .filter((name) => !fs.existsSync(path.join(root, 'node_modules', name, 'package.json')));
if (missing.length) {
  console.error(`Dépendances manquantes : ${missing.join(', ')}.\nLancez « npm install », puis relancez « npm run dev ».`);
  process.exit(1);
}

// On repart d'une interface vide : si la compilation échoue, la page l'indique au lieu de montrer une ancienne version.
fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true });

const children: ChildProcess[] = [];
const stopAll = (code = 0): never => { children.forEach((c) => c.kill()); process.exit(code); };
const run = (label: string, args: string[]): void => {
  const child = spawn(process.execPath, args, { cwd: root, stdio: 'inherit' });
  child.on('exit', (code) => { console.log(`[${label}] arrêté (code ${code})`); stopAll(code ?? 0); });
  children.push(child);
};

run('interface', [viteBin, 'build', '--watch', '--mode', 'development']);
const envFile = fs.existsSync(path.join(root, '.env')) ? ['--env-file=.env'] : [];
run('serveur', [...envFile, '--watch-path=server', 'server/app.ts']);
process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
