// Recherche du logo d'une organisation à partir de l'adresse de son site.
// Le serveur lit la page d'accueil, repère les images candidates (logo, icône Apple, icône SVG, image de partage)
// et renvoie celles qui sont des images valides de 200 Ko au plus, sous forme de data URL.
//
// Sécurité (le serveur va chercher une adresse donnée par l'utilisateur) :
// - seulement http et https, ports standard ;
// - l'adresse IP est vérifiée au moment même de la connexion (option lookup) : rien d'interne au serveur
//   (127.0.0.1, réseau privé, lien local, métadonnées du cloud…), même si le nom de domaine change d'adresse ;
// - redirections suivies à la main (3 au plus), chacune revérifiée ;
// - délai et taille de réponse limités.
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

export interface FetchedResource { status: number; contentType: string; body: Buffer; url: string; truncated?: boolean }
export type ResourceGetter = (url: string, maxBytes: number) => Promise<FetchedResource>;
export interface LogoCandidate { logo: string; source: string }

const MAX_HTML = 600_000;
export const MAX_LOGO = 200_000;

// Adresses interdites : tout ce qui n'est pas une adresse publique d'Internet.
export function isPublicAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // partage d'adresses (CGNAT)
    if (a === 169 && b === 254) return false;            // lien local, métadonnées cloud
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 192 && b === 0) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    return true;
  }
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    if (v === '::' || v === '::1') return false;
    if (v.startsWith('::ffff:')) return isPublicAddress(v.slice(7));
    if (/^(fc|fd|fe8|fe9|fea|feb|ff)/.test(v)) return false;
    return true;
  }
  return false;
}

// Résolution DNS qui refuse les adresses non publiques (utilisée par http/https au moment de se connecter).
const safeLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { all: true }, (err, addresses) => {
    if (err) return (callback as (e: Error) => void)(err);
    const list = addresses as dns.LookupAddress[];
    const bad = list.find((a) => !isPublicAddress(a.address));
    if (bad || !list.length) return (callback as (e: Error) => void)(new Error('Adresse non autorisée.'));
    const opts = options as dns.LookupOptions;
    if (opts?.all) return (callback as (e: null, a: dns.LookupAddress[]) => void)(null, list);
    return (callback as (e: null, a: string, f: number) => void)(null, list[0].address, list[0].family);
  });
};

function checkUrl(raw: string): URL {
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error('Adresse de site invalide.'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Adresse de site invalide (http ou https).');
  if (u.port && u.port !== '80' && u.port !== '443') throw new Error('Adresse de site non autorisée.');
  if (u.username || u.password) throw new Error('Adresse de site non autorisée.');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) && !isPublicAddress(host)) throw new Error('Adresse de site non autorisée.');
  if (/^localhost$|\.localhost$|\.local$|\.internal$/i.test(host)) throw new Error('Adresse de site non autorisée.');
  return u;
}

// Lecture d'une adresse (redirections revérifiées, taille et délai limités).
export const safeGet: ResourceGetter = async (startUrl, maxBytes) => {
  let url = checkUrl(startUrl);
  for (let hop = 0; hop < 4; hop++) {
    const res = await new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer; truncated?: boolean }>((resolve, reject) => {
      const mod = url.protocol === 'https:' ? https : http;
      const req = mod.get(url, {
        lookup: safeLookup, timeout: 8000,
        headers: { 'User-Agent': 'CapJ-logo/1.0 (+https://capj.fr)', Accept: 'text/html,image/*;q=0.9,*/*;q=0.5' },
      }, (r) => {
        const chunks: Buffer[] = [];
        let size = 0;
        r.on('data', (c: Buffer) => {
          size += c.length;
          if (size > maxBytes) { req.destroy(); resolve({ status: r.statusCode ?? 0, headers: r.headers, body: Buffer.concat(chunks), truncated: true }); return; }
          chunks.push(c);
        });
        r.on('end', () => resolve({ status: r.statusCode ?? 0, headers: r.headers, body: Buffer.concat(chunks) }));
        r.on('error', reject);
      });
      req.on('timeout', () => req.destroy(new Error('Le site ne répond pas.')));
      req.on('error', reject);
    });
    if (res.status >= 300 && res.status < 400 && res.headers.location) { url = checkUrl(new URL(res.headers.location, url).toString()); continue; }
    return { status: res.status, contentType: String(res.headers['content-type'] || ''), body: res.body, url: url.toString(), truncated: res.truncated };
  }
  throw new Error('Trop de redirections.');
};

// Type d'image reconnu par son contenu (on ne se fie pas à l'en-tête du site).
export function imageType(body: Buffer): string | null {
  if (body.length > 8 && body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (body.length > 3 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff) return 'image/jpeg';
  if (body.length > 12 && body.toString('latin1', 0, 4) === 'RIFF' && body.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  const head = body.toString('utf8', 0, Math.min(body.length, 1000)).replace(/^﻿/, '').trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return 'image/svg+xml';
  return null;
}

const attr = (tag: string, name: string) => {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return m ? (m[2] ?? m[3] ?? m[4] ?? '').replace(/&amp;/g, '&').trim() : '';
};

// Adresses candidates, de la plus probable à la moins probable.
export function logoCandidates(html: string, pageUrl: string): { url: string; source: string }[] {
  const out: { url: string; source: string; rank: number }[] = [];
  const add = (href: string, source: string, rank: number) => {
    if (!href || href.startsWith('data:')) return;
    try { const u = new URL(href, pageUrl); if (u.protocol === 'http:' || u.protocol === 'https:') out.push({ url: u.toString(), source, rank }); } catch { /* adresse illisible */ }
  };
  for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
    if (/logo/i.test(`${attr(tag, 'src')} ${attr(tag, 'alt')} ${attr(tag, 'class')} ${attr(tag, 'id')}`)) add(attr(tag, 'src'), 'Logo de la page', 1);
  }
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = attr(tag, 'rel').toLowerCase();
    if (rel.includes('apple-touch-icon')) add(attr(tag, 'href'), 'Icône du site', 2);
    else if (/\bicon\b/.test(rel)) {
      const svg = /svg/i.test(attr(tag, 'type')) || /\.svg(\?|$)/i.test(attr(tag, 'href'));
      const size = Number((attr(tag, 'sizes').match(/(\d+)x\d+/) ?? [])[1] || 0);
      add(attr(tag, 'href'), 'Icône du site', svg ? 2.5 : size >= 96 ? 3 : 5);
    }
  }
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    if (/og:logo/i.test(attr(tag, 'property'))) add(attr(tag, 'content'), 'Logo déclaré par le site', 1.5);
    else if (/og:image$/i.test(attr(tag, 'property'))) add(attr(tag, 'content'), 'Image de partage', 4);
  }
  const seen = new Set<string>();
  return out.sort((a, b) => a.rank - b.rank).filter((c) => !seen.has(c.url) && seen.add(c.url)).map(({ url, source }) => ({ url, source }));
}

export async function findLogos(site: string, get: ResourceGetter = safeGet): Promise<LogoCandidate[]> {
  const start = /^https?:\/\//i.test(site.trim()) ? site.trim() : `https://${site.trim()}`;
  const page = await get(start, MAX_HTML);
  if (page.status >= 400 || !page.body.length) throw new Error("Le site n'a pas pu être lu.");
  const html = page.body.toString('utf8');
  const found: LogoCandidate[] = [];
  for (const c of logoCandidates(html, page.url).slice(0, 8)) {
    if (found.length >= 4) break;
    try {
      const img = await get(c.url, MAX_LOGO);
      const type = img.status < 400 ? imageType(img.body) : null;
      if (!type || img.truncated || img.body.length > MAX_LOGO) continue;
      const logo = `data:${type};base64,${img.body.toString('base64')}`;
      if (!found.some((f) => f.logo === logo)) found.push({ logo, source: c.source });
    } catch { /* candidat illisible : on passe au suivant */ }
  }
  return found;
}
