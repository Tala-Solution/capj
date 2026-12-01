// « npm run dev » : recompile l'interface React à chaque modification (vite build --watch)
// et relance le serveur Node quand son code change. Une seule adresse : http://localhost:3000
// Les deux processus sont lancés directement avec Node (sans interpréteur de commandes),
// ce qui fonctionne aussi quand Node est installé dans un dossier contenant des espaces.
'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
if (!fs.existsSync(viteBin)) {
  console.error('Vite est introuvable : lancez d\'abord « npm install ».');
  process.exit(1);
}

const children = [];
const stopAll = (code = 0) => { children.forEach((c) => c.kill()); process.exit(code); };
const run = (label, args) => {
  const child = spawn(process.execPath, args, { cwd: root, stdio: 'inherit' });
  child.on('exit', (code) => { console.log(`[${label}] arrêté (code ${code})`); stopAll(code ?? 0); });
  children.push(child);
};

run('interface', [viteBin, 'build', '--watch', '--mode', 'development']);
const envFile = fs.existsSync(path.join(root, '.env')) ? ['--env-file=.env'] : [];
run('serveur', [...envFile, '--watch-path=server', 'server/app.js']);
process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
