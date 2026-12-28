// Petits outils HTTP : routeur, lecture du corps JSON, cookies, erreurs, fichiers statiques.
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Body, Handler } from './types.ts';

export class HttpError extends Error {
  status: number;
  extra?: Record<string, unknown>;
  constructor(status: number, message: string, extra?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}
// Interrompt la requête avec un statut HTTP et un message affiché à l'utilisateur.
export function fail(status: number, message: string, extra?: Record<string, unknown>): never {
  throw new HttpError(status, message, extra);
}

interface Route { method: string; pattern: string; re: RegExp; keys: string[]; handler: Handler }
export class Router {
  routes: Route[] = [];
  add(method: string, pattern: string, handler: Handler): void {
    // '/api/projects/:id' -> /^\/api\/projects\/([^/]+)$/
    const keys: string[] = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k: string) => { keys.push(k); return '([^/]+)'; }) + '$');
    this.routes.push({ method, pattern, re, keys, handler });
  }
  match(method: string, pathname: string): { handler: Handler; pattern: string; params: Record<string, string> } | null {
    for (const r of this.routes) {
      if (r.method !== method) continue;
      const m = r.re.exec(pathname);
      if (m) {
        const params: Record<string, string> = {};
        r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
        return { handler: r.handler, pattern: r.pattern, params };
      }
    }
    return null;
  }
}

export function readJson(req: IncomingMessage, limit = 1_000_000): Promise<Body> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'Requête trop volumineuse.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const data: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(data && typeof data === 'object' && !Array.isArray(data) ? (data as Body) : {});
      } catch { reject(new HttpError(400, 'JSON invalide.')); }
    });
    req.on('error', reject);
  });
}

// Corps brut (envoi de fichier), limité en taille.
export function readRaw(req: IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > limit) { reject(new HttpError(413, 'Fichier trop volumineux.')); req.resume(); return; }
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'Fichier trop volumineux.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export function parseCookies(header = ''): Record<string, string> {
  const out: Record<string, string> = {};
  header.split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

export const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  // HTTPS obligatoire pendant un an (ignoré par les navigateurs tant que le site est servi en HTTP, donc sans effet en local).
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self'",
};

export function sendJson(res: ServerResponse, status: number, data: unknown, headers: Record<string, string> = {}): void {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...headers });
  res.end(body);
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2', '.map': 'application/json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.webmanifest': 'application/manifest+json',
};

// Écrans de l'application (voir web/src/App.tsx) : servis par la même page vide, que l'interface remplit.
const ECRANS = /^\/(connexion|inscription|mot-de-passe-oublie|reinitialiser|invitation|autoriser|bienvenue|equipe|abonnement|profil|corbeille|console(\/(vue|supervision|organisations|comptes|reglages))?|dev\/mails|projets\/\d+(\/\w+)?)$/;

// Page publique préparée à la compilation (scripts/prerender.ts).
const fichierPublic = (root: string, pathname: string): string => path.join(root, 'pages', pathname === '/' ? 'index.html' : `${pathname.slice(1)}.html`);
export const estPagePublique = (root: string, pathname: string): boolean => /^\/[a-z0-9-]*$/.test(pathname) && fs.existsSync(fichierPublic(root, pathname));

// Page à servir pour une adresse sans extension : page publique préparée à la compilation (scripts/prerender.ts)
// ou page vide de l'application. Seules les pages publiques sont proposées aux moteurs de recherche.
function pageFor(root: string, req: IncomingMessage, pathname: string): { file: string; status: number; headers: Record<string, string> } {
  // « / » : la vitrine pour un visiteur, la liste des projets pour une personne connectée.
  const connecte = pathname === '/' && !!parseCookies(req.headers.cookie).sid;
  const headers: Record<string, string> = pathname === '/' ? { Vary: 'Cookie' } : {};
  if (!connecte && estPagePublique(root, pathname)) return { file: fichierPublic(root, pathname), status: 200, headers };
  const connue = pathname === '/' || ECRANS.test(pathname);
  return { file: path.join(root, 'index.html'), status: connue ? 200 : 404, headers: { ...headers, 'X-Robots-Tag': 'noindex' } };
}

// Pages qui ont changé d'adresse : redirection définitive, pour les liens et les moteurs de recherche.
const DEPLACEES: Record<string, string> = { '/logiciel-gestion-projet-pme': '/logiciel-gestion-projet', '/supervision': '/console/supervision' };

export function serveStatic(root: string, req: IncomingMessage, res: ServerResponse, pathname: string): void {
  // Une seule adresse par page : « /tarifs/ » renvoie vers « /tarifs » (jamais vers « //autre-site »).
  if (/^\/[^/].*\/$/.test(pathname)) {
    const search = new URL(req.url ?? '/', 'http://local').search;
    res.writeHead(301, { Location: pathname.replace(/\/+$/, '') + search, ...SECURITY_HEADERS });
    res.end();
    return;
  }
  const nouvelle = DEPLACEES[pathname];
  if (nouvelle) {
    res.writeHead(301, { Location: nouvelle + new URL(req.url ?? '/', 'http://local').search, ...SECURITY_HEADERS });
    res.end();
    return;
  }
  let file = path.normalize(path.join(root, pathname));
  if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
  let status = 200;
  let headers: Record<string, string> = {};
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    // Fichier demandé (avec extension) absent : 404 ; sinon c'est une page.
    if (path.extname(pathname)) { res.writeHead(404, SECURITY_HEADERS); res.end(); return; }
    ({ file, status, headers } = pageFor(root, req, pathname));
  } else if (path.extname(file) === '.html') headers = { 'X-Robots-Tag': 'noindex' }; // fichier brut : la page a sa propre adresse
  const ext = path.extname(file);
  res.writeHead(status, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300', ...SECURITY_HEADERS, ...headers });
  fs.createReadStream(file).pipe(res);
}
