// « npm run dev » : recompile l'interface React à chaque modification (vite build --watch)
// et relance le serveur Node quand son code change. Une seule adresse : http://localhost:3000
'use strict';
const { spawn } = require('node:child_process');
const path = require('node:path');

const root = path.join(__dirname, '..');
const run = (label, cmd, args) => {
  const child = spawn(cmd, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  child.on('exit', (code) => { console.log(`[${label}] arrêté (code ${code})`); process.exit(code ?? 0); });
  return child;
};

const children = [
  run('interface', 'npx', ['vite', 'build', '--watch', '--mode', 'development']),
  run('serveur', process.execPath, ['--env-file-if-exists=.env', '--watch-path=server', 'server/app.js']),
];
const stop = () => { children.forEach((c) => c.kill()); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
