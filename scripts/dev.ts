// « npm run dev » : recompile l'interface React à chaque modification (vite build --watch)
// et relance le serveur Node quand son code change. Une seule adresse : http://localhost:3000
// Les deux processus sont lancés directement avec Node (sans interpréteur de commandes),
// ce qui fonctionne aussi quand Node est installé dans un dossier contenant des espaces.
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
if (!fs.existsSync(viteBin)) {
  console.error('Vite est introuvable : lancez d\'abord « npm install ».');
  process.exit(1);
}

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
