// Autorisation OAuth 2.1 du connecteur MCP (Claude, ChatGPT) : chaque utilisateur se connecte avec son compte CapJ,
// accepte l'accès sur la page /autoriser, puis l'assistant reçoit un jeton limité à l'adresse /mcp.
// Exigences de Claude : https://claude.com/docs/connectors/building/authentication
// Exigences de ChatGPT : https://developers.openai.com/plugins/build/auth
import crypto from 'node:crypto';
import type { Db } from './db.ts';
import { fail, sendJson, type Router } from './http.ts';
import type { Ctx, UserRow } from './types.ts';

const CODE_TTL_MS = 5 * 60 * 1000;               // code d'autorisation : 5 minutes, usage unique
const ACCESS_TTL_MS = 60 * 60 * 1000;            // jeton d'accès : 1 heure
const REFRESH_TTL_MS = 60 * 24 * 3600 * 1000;    // jeton de renouvellement : 60 jours sans utilisation
const SCOPE = 'tickets';

// Seuls Claude et ChatGPT peuvent recevoir un code : claude.ai (web, bureau, mobile), chatgpt.com
// et Claude Code, qui écoute sur l'ordinateur de l'utilisateur, sur un port variable.
const HOSTED_CALLBACKS = ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback', 'https://chatgpt.com/connector_platform_oauth_redirect'];
// ChatGPT peut aussi utiliser une adresse de retour propre à chaque connexion.
const CHATGPT_CALLBACK = /^https:\/\/chatgpt\.com\/connector\/oauth\/[\w-]{1,100}$/;
const LOOPBACK = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?(\/[^?#]*)?$/;
const withoutPort = (uri: string) => uri.replace(LOOPBACK, 'http://$1$3');
const allowedRedirect = (uri: unknown): uri is string => typeof uri === 'string' && uri.length <= 200 && (HOSTED_CALLBACKS.includes(uri) || CHATGPT_CALLBACK.test(uri) || LOOPBACK.test(uri));
// Assistant qui recevra le code, d'après l'adresse de retour (vérifiée) et non d'après le nom déclaré.
const assistantOf = (uri: string): 'Claude' | 'ChatGPT' => (uri.startsWith('https://chatgpt.com/') ? 'ChatGPT' : 'Claude');

// Enregistrement d'une application (RFC 7591) sans rien stocker : l'identifiant contient le nom et les adresses
// de retour, revérifiées à chaque lecture. Le nom est déclaratif : la page d'autorisation affiche aussi l'adresse.
interface Client { name: string; redirects: string[] }
const encodeClient = (c: Client): string => Buffer.from(JSON.stringify([c.name, c.redirects])).toString('base64url');
function decodeClient(id: unknown): Client | null {
  if (typeof id !== 'string' || id.length > 4000) return null;
  try {
    const [name, redirects] = JSON.parse(Buffer.from(id, 'base64url').toString('utf8'));
    return typeof name === 'string' && Array.isArray(redirects) && redirects.length > 0 && redirects.every(allowedRedirect) ? { name, redirects } : null;
  } catch { return null; }
}

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('base64url');

interface CodeRow { user_id: number; client_id: string; redirect_uri: string; code_challenge: string; expires_at: number }
interface GrantRow { id: number; user_id: number; client_id: string; client_name: string; refresh_expires_at: number; access_expires_at: number; last_used_at: number | null }

export interface OAuthDeps { router: Router; db: Db; now: () => number; baseUrl: string; requireUser: (ctx: Ctx) => UserRow }

export function setupOAuth({ router, db, now, baseUrl, requireUser }: OAuthDeps) {
  const issuer = baseUrl.replace(/\/+$/, '');
  const resource = `${issuer}/mcp`;

  // ---------- Découverte (RFC 9728 et RFC 8414) ----------
  const resourceMetadata = async () => ({
    resource, authorization_servers: [issuer], scopes_supported: [SCOPE], bearer_methods_supported: ['header'], resource_name: 'CapJ',
  });
  router.add('GET', '/.well-known/oauth-protected-resource', resourceMetadata);
  router.add('GET', '/.well-known/oauth-protected-resource/mcp', resourceMetadata);
  router.add('GET', '/.well-known/oauth-authorization-server', async () => ({
    issuer,
    authorization_endpoint: `${issuer}/autoriser`,
    token_endpoint: `${issuer}/api/oauth/token`,
    registration_endpoint: `${issuer}/api/oauth/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: [SCOPE],
    authorization_response_iss_parameter_supported: true,
  }));

  router.add('POST', '/api/oauth/register', async (ctx) => {
    const redirects: unknown = ctx.body.redirect_uris;
    if (!Array.isArray(redirects) || !redirects.length || redirects.length > 5 || !redirects.every(allowedRedirect)) {
      fail(400, 'invalid_redirect_uri', { error_description: 'Ce connecteur est réservé à Claude et à ChatGPT.' });
    }
    const fallback = assistantOf(redirects[0]);
    const name = String(ctx.body.client_name || fallback).trim().slice(0, 60) || fallback;
    sendJson(ctx.res, 201, {
      client_id: encodeClient({ name, redirects }), client_name: name, redirect_uris: redirects,
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', scope: SCOPE,
    });
    return undefined;
  });

  // ---------- Page d'autorisation (interface : web/src/pages/Connector.tsx) ----------
  // Une demande invalide est refusée ici, sans jamais renvoyer le navigateur vers une adresse non vérifiée.
  function checkRequest(p: Record<string, unknown>): { client: Client; clientId: string; redirectUri: string; challenge: string } {
    const client = decodeClient(p.client_id);
    const redirectUri = p.redirect_uri;
    if (!client || !allowedRedirect(redirectUri) || !client.redirects.some((r) => withoutPort(r) === withoutPort(redirectUri))) fail(400, 'Demande de connexion invalide. Relancez la connexion depuis votre assistant.');
    if (p.response_type !== 'code' || p.code_challenge_method !== 'S256' || !/^[\w-]{43}$/.test(String(p.code_challenge))) fail(400, 'Demande de connexion incomplète. Relancez la connexion depuis votre assistant.');
    if (p.resource && String(p.resource).replace(/\/+$/, '') !== resource) fail(400, "Cette demande ne concerne pas l'adresse du connecteur CapJ.");
    return { client, clientId: String(p.client_id), redirectUri, challenge: String(p.code_challenge) };
  }
  router.add('GET', '/api/oauth/request', async (ctx) => {
    requireUser(ctx);
    const r = checkRequest(Object.fromEntries(ctx.query));
    return { assistant: assistantOf(r.redirectUri), client_name: r.client.name, redirect_host: new URL(r.redirectUri).host, local: LOOPBACK.test(r.redirectUri) };
  });
  router.add('POST', '/api/oauth/authorize', async (ctx) => {
    const user = requireUser(ctx);
    const r = checkRequest(ctx.body);
    const back = new URL(r.redirectUri);
    if (ctx.body.accept === true) {
      const code = newToken();
      await db.run('DELETE FROM oauth_codes WHERE expires_at < ?', now());
      await db.run('DELETE FROM oauth_grants WHERE refresh_expires_at < ?', now());
      await db.one('INSERT INTO oauth_codes (code_hash, user_id, client_id, redirect_uri, code_challenge, expires_at) VALUES (?,?,?,?,?,?) RETURNING code_hash',
        sha256(code), user.id, r.clientId, r.redirectUri, r.challenge, now() + CODE_TTL_MS);
      back.searchParams.set('code', code);
    } else back.searchParams.set('error', 'access_denied');
    if (ctx.body.state) back.searchParams.set('state', String(ctx.body.state));
    back.searchParams.set('iss', issuer);
    return { redirect: back.href };
  });

  // ---------- Jetons ----------
  const issue = () => {
    const access = newToken(); const refresh = newToken();
    return {
      row: [sha256(access), now() + ACCESS_TTL_MS, sha256(refresh), now() + REFRESH_TTL_MS] as const,
      reply: { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL_MS / 1000, refresh_token: refresh, scope: SCOPE },
    };
  };
  const invalidGrant = (why: string): never => fail(400, 'invalid_grant', { error_description: why });

  router.add('POST', '/api/oauth/token', async (ctx) => {
    const p = new URLSearchParams(ctx.raw?.toString('utf8'));
    const clientId = p.get('client_id') ?? '';
    if (p.get('resource') && p.get('resource')!.replace(/\/+$/, '') !== resource) fail(400, 'invalid_target', { error_description: 'Ressource inconnue.' });

    if (p.get('grant_type') === 'authorization_code') {
      // Lecture et suppression en une seule requête : un code ne sert qu'une fois, même en cas d'envois simultanés.
      const c = await db.one<CodeRow>('DELETE FROM oauth_codes WHERE code_hash = ? RETURNING *', sha256(p.get('code') ?? ''));
      const challenge = crypto.createHash('sha256').update(p.get('code_verifier') ?? '').digest('base64url');
      if (!c || c.expires_at < now() || c.client_id !== clientId || c.redirect_uri !== p.get('redirect_uri') || c.code_challenge !== challenge) return invalidGrant('Code invalide ou expiré.');
      const t = issue();
      await db.run('INSERT INTO oauth_grants (user_id, client_id, client_name, access_hash, access_expires_at, refresh_hash, refresh_expires_at, created_at) VALUES (?,?,?,?,?,?,?,?)',
        c.user_id, clientId, decodeClient(clientId)?.name ?? assistantOf(c.redirect_uri), ...t.row, now());
      return t.reply;
    }
    if (p.get('grant_type') === 'refresh_token') {
      const hash = sha256(p.get('refresh_token') ?? '');
      const t = issue();
      const { changes } = await db.run(`UPDATE oauth_grants SET access_hash = ?, access_expires_at = ?, refresh_hash = ?, refresh_expires_at = ?, previous_refresh_hash = refresh_hash
        WHERE refresh_hash = ? AND client_id = ? AND refresh_expires_at >= ?`, ...t.row, hash, clientId, now());
      if (changes) return t.reply;
      // Un jeton déjà remplacé qui ressert a pu être volé : la connexion est coupée.
      await db.run('DELETE FROM oauth_grants WHERE previous_refresh_hash = ? AND client_id = ?', hash, clientId);
      return invalidGrant('Connexion expirée ou révoquée.');
    }
    return fail(400, 'unsupported_grant_type');
  });

  // ---------- Connexions de l'utilisateur (page Profil) ----------
  router.add('GET', '/api/connectors', async (ctx) => {
    const u = requireUser(ctx);
    const rows = await db.all<{ id: number; client_name: string; created_at: number; last_used_at: number | null }>(
      'SELECT id, client_name, created_at, last_used_at FROM oauth_grants WHERE user_id = ? AND refresh_expires_at >= ? ORDER BY id DESC', u.id, now());
    return { url: resource, connectors: rows };
  });
  router.add('DELETE', '/api/connectors/:id', async (ctx) => {
    const u = requireUser(ctx);
    const { changes } = await db.run('DELETE FROM oauth_grants WHERE id = ? AND user_id = ?', Number(ctx.params.id), u.id);
    if (!changes) fail(404, 'Connexion introuvable.');
    return { ok: true };
  });

  return {
    // Utilisateur du jeton « Authorization: Bearer … », ou null.
    async bearerUser(header: string | undefined): Promise<UserRow | null> {
      const t = /^Bearer ([\w-]+)$/i.exec(header ?? '')?.[1];
      const g = t && await db.one<GrantRow>('SELECT * FROM oauth_grants WHERE access_hash = ? AND access_expires_at >= ?', sha256(t), now());
      if (!g) return null;
      if (now() - (g.last_used_at ?? 0) > 60000) await db.run('UPDATE oauth_grants SET last_used_at = ? WHERE id = ?', now(), g.id);
      return await db.one<UserRow>('SELECT * FROM users WHERE id = ?', g.user_id);
    },
    challenge: `Bearer resource_metadata="${issuer}/.well-known/oauth-protected-resource/mcp", scope="${SCOPE}"`,
    issuer,
  };
}
