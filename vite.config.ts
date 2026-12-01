// Configuration Vite : le code de l'interface est dans web/, la version compilée dans dist/
// (servie par le serveur Node sur le même port que l'API).
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
  // « npm run dev:web » (facultatif) : serveur Vite sur 5173 avec rechargement instantané,
  // qui transmet les appels /api au serveur Node.
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:3000' },
  },
});
