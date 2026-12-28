// CapJ – serveur de l'application (API REST + temps réel SSE + fichiers statiques).
// Toutes les règles de droits sont vérifiées ici, côté serveur (RG-05).
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openDb, type Param } from './db.ts';
import { createMailer, explainSmtpError, mailerDisabledReason, type Mailer } from './mailer.ts';
import * as D from './domain.ts';
import { estPagePublique, fail, HttpError, Router, readJson, readRaw, parseCookies, sendJson, serveStatic, SECURITY_HEADERS } from './http.ts';
import { findLogos, safeGet, type ResourceGetter } from './logo.ts';
import { createStripe, invoiceSubscription, StripeError, subPeriodEnd, verifyWebhook, type StripeClient, type StripeObject } from './stripe.ts';
import { createFileStore, sniffImage } from './storage.ts';
import { setupOAuth } from './oauth.ts';
import { createMcp } from './mcp.ts';
import { MESURE_ECRANS } from './reglages.ts';
import { vueEnsemble } from './vue.ts';
import { createSupervision } from './supervision.ts';
import { createReglages, etatConfiguration, grilleOffres, listeComptes, listeOrganisations, MAX_UPLOAD_MO } from './console.ts';
import type {
  AttachmentRow, Body, CapRow, ColumnRow, CommentRow, Ctx, DecisionRow, DomainRow, TicketTypeRow, InvitationRow, MemberRow, OrgRow, PlanKey, ProjectRow,
  InvoiceRow, LoginAttemptRow, ResetTokenRow, Role, SessionRow, TicketRow, UserRow,
} from './types.ts';

export interface AppOptions {
  dev?: boolean;
  quiet?: boolean;
  baseUrl?: string;
  now?: () => number;
  databaseUrl?: string;
  publicDir?: string;
  secureCookies?: boolean;
  mailer?: Mailer | null; // null : aucun envoi réel (tests)
  // Paiement : « demo » = paiement simulé (carte 4242, développement) ; « beta » = bêta gratuite, sans paiement
  // (pas de lecture seule en fin d'essai, limites de l'offre Équipe) ; « stripe » = paiement réel par Stripe
  // (clés STRIPE_SECRET_KEY et STRIPE_WEBHOOK_SECRET dans .env). Par défaut : demo en développement, beta en production.
  paiement?: 'demo' | 'beta' | 'stripe';
  stripe?: StripeClient;          // client Stripe de remplacement (tests)
  logoFetch?: ResourceGetter;     // lecture des sites pour la recherche de logo (tests)
  stripeWebhookSecret?: string;   // secret de signature des webhooks (sinon STRIPE_WEBHOOK_SECRET)
  supervision?: string[];  // comptes propriétaires : console et alertes (sinon SUPERVISION_EMAILS)
  mesureEcrans?: boolean;  // sinon : réglage MESURE_ECRANS
  jobs?: boolean; // tâches planifiées (résumé quotidien) : actives par défaut en production
}
// Contexte d'une requête après vérification des droits.
interface OrgCtx { user: UserRow; org: OrgRow; role: Role; isAdmin: boolean }
interface ProjectCtx extends OrgCtx { project: ProjectRow }
type SseClient = { res: ServerResponse; userId: number };
// Champs modifiables d'un ticket, après validation.
interface TicketChanges {
  title?: string; domain_id?: number | null; type_id?: number | null; column_id?: number | null;
  size?: 'S' | 'M' | 'L' | null; assignee_id?: number | null; description?: string;
  cap_id?: number | null; // null = backlog
}

const DAY = 86400000;
const MAX_DESCRIPTION = 200_000;          // caractères de HTML pour une description
const UPLOAD_ROUTE = /^\/api\/tickets\/\d{1,9}\/attachments$/;
const SESSION_IDLE_MS = 30 * DAY;         // session expirée après 30 jours d'inactivité
const LOGIN_MAX_FAILURES = 5;             // 5 échecs …
const LOGIN_LOCK_MS = 15 * 60 * 1000;     // … = 15 minutes d'attente
const RESET_TTL_MS = 60 * 60 * 1000;      // lien « mot de passe oublié » : 1 heure
const INVITE_TTL_MS = 7 * DAY;            // invitation : 7 jours
const UNDO_GRACE_MS = 60 * 1000;          // restauration après suppression (l'interface propose 5 s)
const TRASH_MS = 30 * DAY;                // corbeille des projets

export function createApp(opts: AppOptions = {}) {
  const dev = opts.dev ?? process.env.NODE_ENV !== 'production';
  const baseUrl = opts.baseUrl || process.env.APP_URL || 'http://localhost:3000';
  const now = opts.now || (() => Date.now());
  const envPaiement = ['demo', 'beta', 'stripe'].includes(String(process.env.PAIEMENT)) ? process.env.PAIEMENT as 'demo' | 'beta' | 'stripe' : null;
  const paiement: 'demo' | 'beta' | 'stripe' = opts.paiement ?? envPaiement ?? (dev ? 'demo' : 'beta');
  const beta = paiement === 'beta';
  // Stripe : seulement en mode « stripe ». Sans clé secrète, le serveur refuse de démarrer plutôt que d'encaisser à moitié.
  const stripe: StripeClient | null = paiement !== 'stripe' ? null
    : opts.stripe ?? (process.env.STRIPE_SECRET_KEY ? createStripe(process.env.STRIPE_SECRET_KEY) : null);
  if (paiement === 'stripe' && !stripe) throw new Error('PAIEMENT=stripe : ajoutez STRIPE_SECRET_KEY dans le fichier .env.');
  const stripeWebhookSecret = opts.stripeWebhookSecret ?? process.env.STRIPE_WEBHOOK_SECRET ?? '';
  if (paiement === 'stripe' && !stripeWebhookSecret && !opts.quiet) console.warn('⚠️  STRIPE_WEBHOOK_SECRET absent : les événements Stripe (renouvellements, échecs de paiement) ne seront pas reçus.');
  const db = openDb(opts.databaseUrl || process.env.DATABASE_URL);
  // Interface React compilée par Vite (« npm run build » ou « npm run dev »).
  const publicDir = opts.publicDir || path.join(import.meta.dirname, '..', 'dist');
  const router = new Router();

  // ---------- Accès base (PostgreSQL, voir server/db.ts) ----------
  const { one, all, run, tx } = db;
  const files = createFileStore(db);
  // Nombre renvoyé par une requête « SELECT COUNT(*) n … ».
  const count = async (sql: string, ...params: Param[]): Promise<number> => Number((await one<{ n: number }>(sql, ...params))?.n ?? 0);
  const token = (n = 32) => crypto.randomBytes(n).toString('base64url');

  // ---------- Mots de passe (scrypt, sel aléatoire, comparaison à temps constant) ----------
  function hashPassword(pw: string): string {
    const salt = crypto.randomBytes(16);
    const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
    return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
  }
  function checkPassword(pw: string, stored: string): boolean {
    const [, s, h] = String(stored).split('$');
    if (!s || !h) return false;
    const hash = crypto.scryptSync(pw, Buffer.from(s, 'base64'), 64, { N: 16384, r: 8, p: 1 });
    return crypto.timingSafeEqual(hash, Buffer.from(h, 'base64'));
  }
  const validEmail = (e: unknown): e is string => typeof e === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 200;
  const normEmail = (e: unknown): string => String(e || '').trim().toLowerCase();
  function validPassword(pw: unknown): asserts pw is string {
    if (typeof pw !== 'string' || pw.length < 8) fail(400, 'Le mot de passe doit contenir au moins 8 caractères.');
  }

  // ---------- E-mails ----------
  // Envoi réel par SMTP si configuré dans .env (voir server/mailer.js) ; opts.mailer = null le coupe (tests).
  // En développement, chaque e-mail est aussi gardé dans la boîte « E-mails (dév.) ».
  const mailer = opts.mailer !== undefined ? opts.mailer : createMailer();
  async function sendMail(to: string, subject: string, body: string): Promise<void> {
    // En développement, chaque e-mail est aussi gardé (menu « E-mails (dév.) »), avec l'état de son envoi réel.
    const mailId = dev ? (await run('INSERT INTO mails (to_email, subject, body, status) VALUES (?,?,?,?)', to, subject, body, mailer ? 'en cours' : 'simulé')).lastInsertRowid : null;
    if (dev && !opts.quiet) console.log(`\n📧 À : ${to}\n   Objet : ${subject}\n   ${body.split('\n').join('\n   ')}\n`);
    if (mailer) {
      // Envoi en arrière-plan : la réponse à l'utilisateur n'attend pas le serveur de messagerie.
      mailer.send({ to, subject, text: body })
        .then(async () => {
          if (!opts.quiet) console.log(`✅ E-mail envoyé à ${to}`);
          if (mailId) await run("UPDATE mails SET status = 'envoyé' WHERE id = ?", mailId);
        })
        .catch(async (e) => {
          const why = explainSmtpError(e, mailer.port);
          console.error(`❌ Échec de l'envoi à ${to} : ${why}`);
          if (mailId) await run("UPDATE mails SET status = 'échec', error = ? WHERE id = ?", why, mailId).catch(() => {});
        });
    }
  }

  // ---------- Supervision interne (voir server/supervision.ts) ----------
  const mesureEcrans = opts.mesureEcrans ?? MESURE_ECRANS;
  const reglages = createReglages({ db, now, validEmail, defauts: { alertes: [], mesure_ecrans: true, max_upload_mo: Number(process.env.MAX_UPLOAD_MB) || 10 } });
  const maxUpload = async (): Promise<number> => (await reglages.lire()).max_upload_mo * 1024 * 1024; // taille maximale d'une pièce jointe
  const supervision = createSupervision({
    db, now, baseUrl, reglages: reglages.lireOuDernier,
    emails: opts.supervision ?? String(process.env.SUPERVISION_EMAILS || '').split(/[,;\s]+/).map((e) => e.toLowerCase()).filter(validEmail),
    mesureEcrans,
    estPagePublique: (chemin) => estPagePublique(publicDir, chemin),
    // Envoi attendu jusqu'au bout : une alerte doit partir même si le serveur s'arrête juste après.
    envoyer: async (a, objet, texte) => { if (mailer) await mailer.send({ to: a, subject: objet, text: texte }); else await sendMail(a, objet, texte); },
  });
  const { signaler } = supervision;

  // ---------- Temps réel : abonnés SSE par projet ----------
  const streams = new Map<number, Set<SseClient>>(); // projectId -> abonnés
  function broadcast(projectId: number, event: Record<string, unknown>): void {
    const set = streams.get(Number(projectId));
    if (!set) return;
    const data = `data: ${JSON.stringify(event)}\n\n`;
    for (const c of set) c.res.write(data);
  }
  function presence(projectId: number): void {
    const set = streams.get(Number(projectId)) || new Set<SseClient>();
    const ids = [...new Set([...set].map((c) => c.userId))];
    broadcast(projectId, { type: 'presence', users: ids });
  }

  // ---------- Contexte de la requête ----------
  async function getSessionUser(req: IncomingMessage): Promise<{ user: UserRow; sid: string } | null> {
    const sid = parseCookies(req.headers.cookie).sid;
    if (!sid) return null;
    const s = await one<SessionRow>('SELECT * FROM sessions WHERE token = ?', sid);
    if (!s) return null;
    if (now() - s.last_seen > SESSION_IDLE_MS) { await run('DELETE FROM sessions WHERE token = ?', sid); return null; }
    if (now() - s.last_seen > 60000) await run('UPDATE sessions SET last_seen = ? WHERE token = ?', now(), sid);
    const user = await one<UserRow>('SELECT * FROM users WHERE id = ?', s.user_id);
    if (user) void supervision.activite(user);
    return user ? { user, sid } : null;
  }
  function requireUser(ctx: Ctx): UserRow { if (!ctx.user) fail(401, 'Connexion requise.'); return ctx.user; }
  async function membership(userId: number, orgId: number): Promise<MemberRow | null> { return await one<MemberRow>('SELECT * FROM members WHERE org_id = ? AND user_id = ?', orgId, userId); }
  async function touchMember(orgId: number, userId: number): Promise<void> { await run("UPDATE members SET last_access = now() WHERE org_id = ? AND user_id = ?", orgId, userId); }

  // Organisation (existe forcément quand on en est membre).
  async function getOrg(orgId: number): Promise<OrgRow> {
    return (await one<OrgRow>('SELECT * FROM orgs WHERE id = ?', orgId)) ?? fail(404, 'Organisation introuvable.');
  }
  const userName = async (id: number | null | undefined): Promise<string> =>
    (await one<{ name: string }>('SELECT name FROM users WHERE id = ?', id))?.name ?? 'Utilisateur supprimé';

  // Organisation courante de l'utilisateur (vérifie l'appartenance).
  async function requireOrg(ctx: Ctx): Promise<OrgCtx> {
    const user = requireUser(ctx);
    const orgId = user.current_org_id;
    const m = orgId && await membership(user.id, orgId);
    if (!m) fail(409, "Aucune organisation sélectionnée.", { code: 'NO_ORG' });
    const org = await getOrg(m.org_id);
    return { user, org, role: m.role, isAdmin: m.role === 'admin' };
  }
  function requireAdmin<C extends OrgCtx>(c: C): C { if (!c.isAdmin) fail(403, 'Action réservée aux admins.'); return c; }
  // Bêta gratuite : jamais de lecture seule pour cause d'essai terminé.
  // Lecture seule : essai terminé sans abonnement, ou abonnement résilié arrivé à échéance.
  function isReadOnly(org: OrgRow): boolean { return !beta && ((org.sub_status === 'trial' && now() > org.trial_ends_at) || org.sub_status === 'ended'); }
  const readOnlySince = (org: OrgRow) => (org.sub_status === 'ended' ? org.period_end ?? now() : org.trial_ends_at);
  // Limites de l'offre ; pendant la bêta gratuite, une organisation à l'essai a celles de l'offre Équipe.
  // Mode bêta (paiement non ouvert) : l'offre gratuite profite des limites d'Équipe, faute de pouvoir changer d'offre.
  function limitsOf(org: OrgRow): D.Plan { return beta && !D.isPaidPlan(org.plan) ? D.PLANS.equipe : D.PLANS[org.plan]; }
  function requireWritable<C extends OrgCtx>(c: C): C {
    if (isReadOnly(c.org)) fail(402, "L'organisation est en lecture seule. Choisissez une offre pour continuer.", { code: 'READ_ONLY' });
    return c;
  }
  // Projet accessible : même organisation que l'utilisateur, sinon 404 (on ne révèle pas son existence).
  async function requireProject(ctx: Ctx, projectId: string | number, { write = false } = {}): Promise<ProjectCtx> {
    const user = requireUser(ctx);
    if (!/^\d{1,9}$/.test(String(projectId))) fail(404, 'Projet introuvable.');
    const p = await one<ProjectRow>('SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL', Number(projectId));
    const m = p && await membership(user.id, p.org_id);
    if (!m) fail(404, 'Projet introuvable.');
    const org = await getOrg(m.org_id);
    const c: ProjectCtx = { user, org, role: m.role, isAdmin: m.role === 'admin', project: p! };
    if (write) {
      requireWritable(c);
      if (c.project.archived) fail(409, 'Projet archivé : il est en lecture seule.');
    }
    return c;
  }
  // Récupère une ligne d'une table enfant et vérifie l'accès via son projet.
  async function requireChild<T extends { org_id: number; project_id: number }>(ctx: Ctx, table: string, id: string | number, opts2?: { write?: boolean }): Promise<ProjectCtx & { row: T }> {
    if (!/^\d{1,9}$/.test(String(id))) fail(404, 'Élément introuvable.');
    const row = await one<T>(`SELECT * FROM ${table} WHERE id = ?`, Number(id));
    if (!row) fail(404, 'Élément introuvable.');
    const c = await requireProject(ctx, row.project_id, opts2);
    if (row.org_id !== c.project.org_id) fail(404, 'Élément introuvable.');
    return { ...c, row };
  }

  // ---------- Sessions ----------
  async function startSession(res: ServerResponse, userId: number): Promise<void> {
    const t = token();
    await run('INSERT INTO sessions (token, user_id, last_seen) VALUES (?,?,?)', t, userId, now());
    res.setHeader('Set-Cookie', `sid=${t}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_IDLE_MS / 1000}${opts.secureCookies ? '; Secure' : ''}`);
  }
  const publicUser = (u: UserRow | null) => u && ({ id: u.id, name: u.name, email: u.email, email_verified: !!u.email_verified, theme: u.theme, notif_assign: !!u.notif_assign, notif_daily: !!u.notif_daily, current_org_id: u.current_org_id });

  // ===================================================================
  // AUTHENTIFICATION
  // ===================================================================
  router.add('POST', '/api/auth/signup', async (ctx) => {
    const { name, email: rawEmail, password } = ctx.body;
    const email = normEmail(rawEmail);
    if (!name || !String(name).trim()) fail(400, 'Indiquez votre nom.');
    if (!validEmail(email)) fail(400, 'Adresse e-mail invalide.');
    validPassword(password);
    if (await one('SELECT id FROM users WHERE email = ?', email)) fail(409, 'Un compte existe déjà avec cette adresse.');
    const vt = token();
    const r = await run('INSERT INTO users (email, name, password_hash, verify_token) VALUES (?,?,?,?)', email, String(name).trim().slice(0, 80), hashPassword(password), vt);
    await sendMail(email, 'Confirmez votre adresse e-mail', `Bonjour ${name},\n\nConfirmez votre adresse pour créer votre premier projet :\n${baseUrl}/api/auth/verify?token=${vt}\n\nL'équipe CapJ`);
    await startSession(ctx.res, Number(r.lastInsertRowid));
    return { user: publicUser(await one<UserRow>('SELECT * FROM users WHERE id = ?', r.lastInsertRowid)) };
  });

  router.add('GET', '/api/auth/verify', async (ctx) => {
    const t = ctx.query.get('token');
    const u = t && await one<UserRow>('SELECT * FROM users WHERE verify_token = ?', t);
    if (u) await run('UPDATE users SET email_verified = 1, verify_token = NULL WHERE id = ?', u.id);
    ctx.res.writeHead(302, { Location: u ? '/?verified=1' : '/?verified=0' });
    ctx.res.end();
    return undefined;
  });

  router.add('POST', '/api/auth/resend-verification', async (ctx) => {
    const u = requireUser(ctx);
    if (u.email_verified) return { ok: true };
    const vt = token();
    await run('UPDATE users SET verify_token = ? WHERE id = ?', vt, u.id);
    await sendMail(u.email, 'Confirmez votre adresse e-mail', `Lien de confirmation :\n${baseUrl}/api/auth/verify?token=${vt}`);
    return { ok: true };
  });

  router.add('POST', '/api/auth/login', async (ctx) => {
    const email = normEmail(ctx.body.email);
    const attempt = await one<LoginAttemptRow>('SELECT * FROM login_attempts WHERE email = ?', email);
    if (attempt && attempt.locked_until > now()) {
      const min = Math.ceil((attempt.locked_until - now()) / 60000);
      fail(429, `Trop de tentatives. Réessayez dans ${min} minute${min > 1 ? 's' : ''}.`);
    }
    const u = await one<UserRow>('SELECT * FROM users WHERE email = ?', email);
    if (!u || !checkPassword(String(ctx.body.password || ''), u.password_hash)) {
      const failures = (attempt && attempt.locked_until <= now() && attempt.failures >= LOGIN_MAX_FAILURES ? 0 : attempt?.failures || 0) + 1;
      const locked = failures >= LOGIN_MAX_FAILURES ? now() + LOGIN_LOCK_MS : 0;
      await run('INSERT INTO login_attempts (email, failures, locked_until) VALUES (?,?,?) ON CONFLICT(email) DO UPDATE SET failures = excluded.failures, locked_until = excluded.locked_until', email, failures, locked);
      fail(401, 'E-mail ou mot de passe incorrect.');
    }
    await run('DELETE FROM login_attempts WHERE email = ?', email);
    await startSession(ctx.res, u.id);
    return { user: publicUser(u) };
  });

  router.add('POST', '/api/auth/logout', async (ctx) => {
    if (ctx.sid) await run('DELETE FROM sessions WHERE token = ?', ctx.sid);
    ctx.res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
    return { ok: true };
  });

  router.add('POST', '/api/auth/forgot', async (ctx) => {
    const u = await one<UserRow>('SELECT * FROM users WHERE email = ?', normEmail(ctx.body.email));
    if (u) {
      const t = token();
      await run('INSERT INTO reset_tokens (token, user_id, expires_at) VALUES (?,?,?)', t, u.id, now() + RESET_TTL_MS);
      await sendMail(u.email, 'Réinitialiser votre mot de passe', `Ce lien est valable 1 heure et ne sert qu'une fois :\n${baseUrl}/reinitialiser?token=${t}`);
    }
    return { ok: true }; // même réponse que le compte existe ou non
  });

  router.add('POST', '/api/auth/reset', async (ctx) => {
    const r = await one<ResetTokenRow>('SELECT * FROM reset_tokens WHERE token = ?', String(ctx.body.token || ''));
    if (!r || r.used || r.expires_at < now()) fail(400, 'Lien invalide ou expiré. Refaites une demande.');
    validPassword(ctx.body.password);
    await tx(async () => {
      await run('UPDATE reset_tokens SET used = 1 WHERE token = ?', r.token);
      await run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(ctx.body.password), r.user_id);
      await run('DELETE FROM sessions WHERE user_id = ?', r.user_id); // déconnecte les autres appareils
      await run('DELETE FROM oauth_grants WHERE user_id = ?', r.user_id); // et les connexions avec Claude et ChatGPT
      await run('DELETE FROM oauth_codes WHERE user_id = ?', r.user_id);
    });
    return { ok: true };
  });

  // ===================================================================
  // PROFIL
  // ===================================================================
  router.add('GET', '/api/me', async (ctx) => {
    const me = ctx.user;
    if (!me) return { user: null };
    const orgs = await all<{ id: number; name: string; logo: string | null; role: Role }>(`SELECT o.id, o.name, o.logo, m.role FROM members m JOIN orgs o ON o.id = m.org_id WHERE m.user_id = ? ORDER BY o.name`, me.id);
    let current = orgs.find((o) => o.id === me.current_org_id) || null;
    if (!current && orgs.length) { current = orgs[0]; await run('UPDATE users SET current_org_id = ? WHERE id = ?', current.id, me.id); }
    let org = null;
    if (current) {
      const o = await getOrg(current.id);
      await touchMember(o.id, me.id);
      org = { id: o.id, name: o.name, logo: o.logo, role: current.role, plan: o.plan, sub_status: o.sub_status, trial_ends_at: o.trial_ends_at, read_only: isReadOnly(o) };
    }
    const u = await one<UserRow>('SELECT * FROM users WHERE id = ?', me.id);
    return { user: publicUser(u), orgs, org, dev, proprietaire: supervision.autorise(me) };
  });

  router.add('PATCH', '/api/me', async (ctx) => {
    const u = requireUser(ctx);
    const b = ctx.body;
    if (b.name !== undefined) { if (!String(b.name).trim()) fail(400, 'Le nom est obligatoire.'); await run('UPDATE users SET name = ? WHERE id = ?', String(b.name).trim().slice(0, 80), u.id); }
    if (b.theme !== undefined) { if (!['clair', 'sombre', 'auto'].includes(b.theme)) fail(400, 'Thème inconnu.'); await run('UPDATE users SET theme = ? WHERE id = ?', b.theme, u.id); }
    if (b.notif_assign !== undefined) await run('UPDATE users SET notif_assign = ? WHERE id = ?', b.notif_assign ? 1 : 0, u.id);
    if (b.notif_daily !== undefined) await run('UPDATE users SET notif_daily = ? WHERE id = ?', b.notif_daily ? 1 : 0, u.id);
    if (b.new_password !== undefined) {
      if (!checkPassword(String(b.current_password || ''), u.password_hash)) fail(400, 'Mot de passe actuel incorrect.');
      validPassword(b.new_password);
      await run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(b.new_password), u.id);
    }
    return { user: publicUser(await one<UserRow>('SELECT * FROM users WHERE id = ?', u.id)) };
  });

  // ===================================================================
  // ORGANISATIONS
  // ===================================================================
  router.add('POST', '/api/orgs', async (ctx) => {
    const u = requireUser(ctx);
    const name = String(ctx.body.name || '').trim();
    if (!name) fail(400, "Donnez un nom à votre organisation.");
    const id = await tx(async () => {
      // Toute nouvelle organisation démarre sur l'offre Gratuit, sans limite de durée.
      const r = await run("INSERT INTO orgs (name, trial_ends_at, plan, sub_status) VALUES (?,?,'demarrage','free')", name.slice(0, 80), now());
      const orgId = Number(r.lastInsertRowid);
      await run("INSERT INTO members (org_id, user_id, role, last_access) VALUES (?,?,'admin',now())", orgId, u.id); // RG-01
      await run('UPDATE users SET current_org_id = ? WHERE id = ?', orgId, u.id);
      return orgId;
    });
    return { id };
  });

  router.add('POST', '/api/orgs/:id/switch', async (ctx) => {
    const u = requireUser(ctx);
    if (!await membership(u.id, Number(ctx.params.id))) fail(404, 'Organisation introuvable.');
    await run('UPDATE users SET current_org_id = ? WHERE id = ?', Number(ctx.params.id), u.id);
    return { ok: true };
  });

  async function orgUsage(orgId: number): Promise<{ members: number; pending: number; projects: number }> {
    const members = (await count('SELECT COUNT(*) n FROM members WHERE org_id = ?', orgId));
    const pending = (await count("SELECT COUNT(*) n FROM invitations WHERE org_id = ? AND status = 'pending' AND expires_at > ?", orgId, now()));
    const projects = (await count('SELECT COUNT(*) n FROM projects WHERE org_id = ? AND archived = 0 AND deleted_at IS NULL', orgId));
    return { members, pending, projects };
  }
  // Limites « illimité » envoyées comme null (Infinity n'existe pas en JSON).
  const planInfo = (plan: PlanKey) => { const p = D.PLANS[plan]; return { ...p, members: p.members === Infinity ? null : p.members, projects: p.projects === Infinity ? null : p.projects }; };

  router.add('GET', '/api/org', async (ctx) => {
    const c = await requireOrg(ctx);
    const members = await all(`SELECT u.id, u.name, u.email, m.role, m.joined_at, m.last_access FROM members m JOIN users u ON u.id = m.user_id WHERE m.org_id = ? ORDER BY u.name`, c.org.id);
    const invitations = c.isAdmin ? await all("SELECT id, email, role, expires_at, status FROM invitations WHERE org_id = ? AND status = 'pending' ORDER BY id DESC", c.org.id) : [];
    return {
      org: { id: c.org.id, name: c.org.name, logo: c.org.logo, plan: c.org.plan, billing_cycle: c.org.billing_cycle, sub_status: c.org.sub_status, trial_ends_at: c.org.trial_ends_at, read_only: isReadOnly(c.org) },
      role: c.role, members, invitations, usage: await orgUsage(c.org.id), plan: planInfo(c.org.plan),
    };
  });

  router.add('PATCH', '/api/org', async (ctx) => {
    const c = requireWritable(requireAdmin(await requireOrg(ctx)));
    if (ctx.body.name !== undefined) { const n = String(ctx.body.name).trim(); if (!n) fail(400, 'Le nom est obligatoire.'); await run('UPDATE orgs SET name = ? WHERE id = ?', n.slice(0, 80), c.org.id); }
    if (ctx.body.logo !== undefined) {
      const logo = ctx.body.logo;
      if (logo && !/^data:image\/(png|jpeg|svg\+xml|webp);base64,/.test(logo)) fail(400, 'Logo : image PNG, JPEG, SVG ou WebP attendue.');
      if (logo && logo.length > 300_000) fail(400, 'Logo trop lourd (200 Ko maximum).');
      await run('UPDATE orgs SET logo = ? WHERE id = ?', logo || null, c.org.id);
    }
    return { ok: true };
  });
  // Recherche du logo sur le site de l'organisation (admin) : renvoie jusqu'à 4 images candidates à choisir.
  // Au plus 10 recherches par organisation et par quart d'heure.
  const logoSearches = new Map<number, number[]>();
  router.add('POST', '/api/org/logo/lookup', async (ctx) => {
    const c = requireWritable(requireAdmin(await requireOrg(ctx)));
    const site = String(ctx.body.url || '').trim().slice(0, 500);
    if (!site) fail(400, "Indiquez l'adresse du site.");
    const recent = (logoSearches.get(c.org.id) ?? []).filter((t) => now() - t < 15 * 60_000);
    if (recent.length >= 10) fail(429, 'Trop de recherches : réessayez dans un quart d\'heure.');
    logoSearches.set(c.org.id, [...recent, now()]);
    let logos;
    try { logos = await findLogos(site, opts.logoFetch ?? safeGet); } catch (e) {
      const err = e as NodeJS.ErrnoException;
      fail(422, err.code === 'ENOTFOUND' ? "Site introuvable : vérifiez l'adresse." : err.code ? "Le site n'a pas pu être lu." : err.message);
    }
    if (!logos.length) fail(404, "Aucun logo trouvé sur ce site. Vous pouvez déposer le fichier à la place.");
    return { logos };
  });

  // Suppression définitive d'une organisation et de toutes ses données (demande d'un admin, ou 90 jours
  // après la fin de l'essai ou de l'abonnement). Le contenu des pièces jointes passe par le module de stockage.
  async function deleteOrgData(orgId: number): Promise<void> {
    await tx(async () => {
      for (const a of await all<{ id: number }>('SELECT id FROM attachments WHERE org_id = ?', orgId)) await files.remove(a.id);
      await run('DELETE FROM attachments WHERE org_id = ?', orgId);
      for (const t of ['comments', 'tickets', 'history', 'decisions', 'domains', 'ticket_types', 'columns', 'caps', 'invoices']) await run(`DELETE FROM ${t} WHERE org_id = ?`, orgId);
      await run('DELETE FROM user_filters WHERE project_id IN (SELECT id FROM projects WHERE org_id = ?)', orgId);
      await run('DELETE FROM projects WHERE org_id = ?', orgId);
      await run('DELETE FROM invitations WHERE org_id = ?', orgId);
      await run('UPDATE users SET current_org_id = NULL WHERE current_org_id = ?', orgId);
      await run('DELETE FROM members WHERE org_id = ?', orgId);
      await run('DELETE FROM orgs WHERE id = ?', orgId);
    });
  }

  // Suppression définitive de l'organisation (RGPD) : il faut retaper son nom.
  router.add('DELETE', '/api/org', async (ctx) => {
    const c = requireAdmin(await requireOrg(ctx));
    if (String(ctx.body.confirm_name || '').trim() !== c.org.name) fail(400, "Retapez exactement le nom de l'organisation pour confirmer.");
    // Abonnement Stripe en cours : arrêté d'abord, pour ne plus rien prélever après la suppression.
    if (stripe && c.org.stripe_subscription_id && c.org.sub_status === 'active') {
      await viaStripe(() => stripe.del(`/subscriptions/${c.org.stripe_subscription_id}`));
    }
    await deleteOrgData(c.org.id);
    return { ok: true };
  });

  // Export RGPD de toutes les données de l'organisation.
  router.add('GET', '/api/org/export', async (ctx) => {
    const c = requireAdmin(await requireOrg(ctx));
    const id = c.org.id;
    const data = {
      exported_at: new Date(now()).toISOString(),
      organisation: await one('SELECT id, name, plan, billing_cycle, sub_status, created_at FROM orgs WHERE id = ?', id),
      membres: await all('SELECT u.id, u.name, u.email, m.role, m.joined_at, m.last_access FROM members m JOIN users u ON u.id = m.user_id WHERE m.org_id = ?', id),
      projets: await all('SELECT * FROM projects WHERE org_id = ?', id),
      colonnes: await all('SELECT * FROM columns WHERE org_id = ?', id),
      caps: await all('SELECT * FROM caps WHERE org_id = ?', id),
      domaines: await all('SELECT * FROM domains WHERE org_id = ?', id),
      types: await all('SELECT * FROM ticket_types WHERE org_id = ?', id),
      tickets: await all('SELECT * FROM tickets WHERE org_id = ?', id),
      historique: await all('SELECT * FROM history WHERE org_id = ?', id),
      commentaires: await all('SELECT * FROM comments WHERE org_id = ?', id),
      pieces_jointes: await all('SELECT id, ticket_id, name, mime, size, created_at FROM attachments WHERE org_id = ?', id), // métadonnées (fichiers téléchargeables dans l'application)
      decisions: await all('SELECT * FROM decisions WHERE org_id = ?', id),
      factures: await all('SELECT * FROM invoices WHERE org_id = ?', id),
      retours: await all('SELECT id, type, rating, message, page, status, created_at FROM feedback WHERE org_id = ?', id),
    };
    ctx.res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="capj-export-${id}.json"`, ...SECURITY_HEADERS });
    ctx.res.end(JSON.stringify(data, null, 2));
    return undefined;
  });

  // ---------- Membres ----------
  async function adminCount(orgId: number): Promise<number> { return (await count("SELECT COUNT(*) n FROM members WHERE org_id = ? AND role = 'admin'", orgId)); }

  router.add('PATCH', '/api/org/members/:userId', async (ctx) => {
    const c = requireWritable(requireAdmin(await requireOrg(ctx)));
    const target = await membership(Number(ctx.params.userId), c.org.id);
    if (!target) fail(404, 'Membre introuvable.');
    const role = ctx.body.role;
    if (!['admin', 'collaborateur'].includes(role)) fail(400, 'Rôle inconnu.');
    if (target.role === 'admin' && role !== 'admin' && await adminCount(c.org.id) <= 1) fail(409, "L'organisation doit garder au moins un admin."); // RG-02
    await run('UPDATE members SET role = ? WHERE org_id = ? AND user_id = ?', role, c.org.id, target.user_id);
    return { ok: true };
  });

  router.add('DELETE', '/api/org/members/:userId', async (ctx) => {
    const c = requireWritable(requireAdmin(await requireOrg(ctx)));
    const uid = Number(ctx.params.userId);
    const target = await membership(uid, c.org.id);
    if (!target) fail(404, 'Membre introuvable.');
    if (target.role === 'admin' && await adminCount(c.org.id) <= 1) fail(409, "Impossible de retirer le dernier admin."); // RG-02
    await tx(async () => {
      // RG-03 : ses tickets passent « Non assigné », l'auteur d'origine reste dans l'historique.
      const tickets = await all('SELECT id FROM tickets WHERE org_id = ? AND assignee_id = ? AND deleted_at IS NULL', c.org.id, uid);
      const who = await userName(uid);
      for (const t of tickets) await run('INSERT INTO history (org_id, ticket_id, user_id, field, old_value, new_value) VALUES (?,?,?,?,?,?)', c.org.id, t.id, c.user.id, 'responsable', who, null);
      await run('UPDATE tickets SET assignee_id = NULL WHERE org_id = ? AND assignee_id = ?', c.org.id, uid);
      await run('UPDATE domains SET decider_id = NULL WHERE org_id = ? AND decider_id = ?', c.org.id, uid);
      await run('DELETE FROM members WHERE org_id = ? AND user_id = ?', c.org.id, uid);
      await run('UPDATE users SET current_org_id = NULL WHERE id = ? AND current_org_id = ?', uid, c.org.id);
    });
    for (const p of await all('SELECT id FROM projects WHERE org_id = ?', c.org.id)) broadcast(p.id, { type: 'changed', by: c.user.id });
    return { ok: true };
  });

  // ---------- Invitations ----------
  async function sendInvitation(org: OrgRow, inv: { email: string; role: string; token: string }, inviter: UserRow): Promise<void> {
    await sendMail(inv.email, `${inviter.name} vous invite sur CapJ`, `Bonjour,\n\n${inviter.name} vous invite à rejoindre « ${org.name} » en tant que ${inv.role}.\nCe lien est valable 7 jours :\n${baseUrl}/invitation?token=${inv.token}`);
  }

  router.add('POST', '/api/org/invitations', async (ctx) => {
    const c = requireWritable(requireAdmin(await requireOrg(ctx)));
    const email = normEmail(ctx.body.email);
    const role = ctx.body.role || 'collaborateur';
    if (!validEmail(email)) fail(400, 'Adresse e-mail invalide.');
    if (!['admin', 'collaborateur'].includes(role)) fail(400, 'Rôle inconnu.');
    if (await one('SELECT 1 FROM members m JOIN users u ON u.id = m.user_id WHERE m.org_id = ? AND u.email = ?', c.org.id, email)) fail(409, 'Cette personne fait déjà partie de l\'organisation.');
    const existing = await one<InvitationRow>("SELECT * FROM invitations WHERE org_id = ? AND email = ? AND status = 'pending' AND expires_at > ?", c.org.id, email, now());
    if (existing) fail(409, 'Une invitation est déjà en attente pour cette adresse : renvoyez-la.');
    const u = await orgUsage(c.org.id);
    const limit = limitsOf(c.org).members;
    if (u.members + u.pending >= limit) fail(402, `Votre offre ${limitsOf(c.org).label} est limitée à ${limit} membres (invitations en attente comprises). Changez d'offre pour inviter davantage.`, { code: 'PLAN_LIMIT' });
    const inv = { email, role, token: token(), expires_at: now() + INVITE_TTL_MS };
    await run('INSERT INTO invitations (org_id, email, role, token, expires_at, created_by) VALUES (?,?,?,?,?,?)', c.org.id, email, role, inv.token, inv.expires_at, c.user.id);
    await sendInvitation(c.org, inv, c.user);
    return { ok: true };
  });

  router.add('POST', '/api/org/invitations/:id/resend', async (ctx) => {
    const c = requireWritable(requireAdmin(await requireOrg(ctx)));
    const inv = await one<InvitationRow>("SELECT * FROM invitations WHERE id = ? AND org_id = ? AND status = 'pending'", Number(ctx.params.id), c.org.id);
    if (!inv) fail(404, 'Invitation introuvable.');
    inv.token = token(); inv.expires_at = now() + INVITE_TTL_MS;
    await run('UPDATE invitations SET token = ?, expires_at = ? WHERE id = ?', inv.token, inv.expires_at, inv.id);
    await sendInvitation(c.org, inv, c.user);
    return { ok: true };
  });

  router.add('DELETE', '/api/org/invitations/:id', async (ctx) => {
    const c = requireAdmin(await requireOrg(ctx));
    const r = await run("UPDATE invitations SET status = 'cancelled' WHERE id = ? AND org_id = ? AND status = 'pending'", Number(ctx.params.id), c.org.id);
    if (!r.changes) fail(404, 'Invitation introuvable.');
    return { ok: true };
  });

  router.add('GET', '/api/invitations/:token', async (ctx) => {
    const inv = await one<InvitationRow & { org_name: string }>('SELECT i.*, o.name AS org_name FROM invitations i JOIN orgs o ON o.id = i.org_id WHERE token = ?', ctx.params.token);
    if (!inv || inv.status !== 'pending' || inv.expires_at < now()) fail(404, 'Invitation invalide, annulée ou expirée.');
    return { org_name: inv.org_name, email: inv.email, role: inv.role, has_account: !!await one('SELECT 1 FROM users WHERE email = ?', inv.email) };
  });

  router.add('POST', '/api/invitations/:token/accept', async (ctx) => {
    const u = requireUser(ctx);
    const inv = await one<InvitationRow>('SELECT * FROM invitations WHERE token = ?', ctx.params.token);
    if (!inv || inv.status !== 'pending' || inv.expires_at < now()) fail(404, 'Invitation invalide, annulée ou expirée.');
    if (inv.email !== u.email) fail(403, `Cette invitation est destinée à ${inv.email}. Connectez-vous avec cette adresse.`);
    await tx(async () => {
      if (!await membership(u.id, inv.org_id)) await run("INSERT INTO members (org_id, user_id, role, last_access) VALUES (?,?,?,now())", inv.org_id, u.id, inv.role);
      await run("UPDATE invitations SET status = 'accepted' WHERE id = ?", inv.id);
      await run('UPDATE users SET current_org_id = ?, email_verified = 1 WHERE id = ?', inv.org_id, u.id); // le lien prouve l'adresse
    });
    return { org_id: inv.org_id };
  });

  // ===================================================================
  // ABONNEMENT : paiement simulé (« demo »), gratuit (« beta ») ou réel par Stripe (« stripe »)
  // ===================================================================
  // Erreur Stripe → message compréhensible (la carte refusée garde le motif donné par Stripe).
  async function viaStripe<T>(fn: () => Promise<T>): Promise<T> {
    try { return await fn(); } catch (e) {
      if (!(e instanceof StripeError)) throw e;
      console.error('Stripe :', e.status, e.code, e.message);
      if (e.status === 402) fail(402, `Paiement refusé : ${e.message}`);
      fail(502, 'Le service de paiement ne répond pas comme prévu. Réessayez dans un instant ; si cela persiste, écrivez-nous.'
        + (dev ? ` [Stripe ${e.status}${e.code ? ` ${e.code}` : ''} : ${e.message}]` : '')); // détail visible en développement seulement
    }
  }
  const customerId = (x: unknown): string | null => (typeof x === 'string' ? x : (x as StripeObject | null)?.id ?? null);
  // Produits et prix Stripe créés à la demande, retrouvés ensuite par leur identifiant (capj_<offre>) et leur
  // clé de recherche (capj_<offre>_<rythme>) : rien à configurer à la main dans le tableau de bord Stripe.
  const priceIds = new Map<string, string>();
  async function stripePrice(plan: PlanKey, cycle: 'mensuel' | 'annuel'): Promise<string> {
    // Le montant fait partie de la clé : un changement de tarif crée de nouveaux prix Stripe ; les abonnés en cours
    // gardent l'ancien prix jusqu'à ce qu'ils changent d'offre.
    const key = `capj_${plan}_${cycle}_${Math.round(D.planPrice(plan, cycle) * 100)}`;
    const known = priceIds.get(key);
    if (known) return known;
    const found = await stripe!.get('/prices', { lookup_keys: [key], active: true, limit: 1 });
    let id: string | undefined = found.data?.[0]?.id;
    if (!id) {
      const product = `capj_${plan}`;
      try { await stripe!.get(`/products/${product}`); } catch (e) {
        if (!(e instanceof StripeError && e.status === 404)) throw e;
        await stripe!.post('/products', { id: product, name: `CapJ – offre ${D.PLANS[plan].label}`, metadata: { capj_plan: plan } });
      }
      id = (await stripe!.post('/prices', {
        product, currency: 'eur', unit_amount: Math.round(D.planPrice(plan, cycle) * 100), tax_behavior: 'exclusive',
        recurring: { interval: cycle === 'annuel' ? 'year' : 'month' }, lookup_key: key, metadata: { capj_plan: plan, capj_cycle: cycle },
      })).id as string;
    }
    priceIds.set(key, id);
    return id;
  }
  // TVA française à 20 %, ajoutée aux prix HT (taux créé une fois, retrouvé par sa métadonnée).
  let taxRateId: string | null = null;
  async function stripeTaxRate(): Promise<string> {
    if (taxRateId) return taxRateId;
    const list = await stripe!.get('/tax_rates', { active: true, limit: 100 });
    const found = (list.data as StripeObject[] | undefined)?.find((r) => r.metadata?.capj === 'tva-fr-20');
    taxRateId = (found ?? await stripe!.post('/tax_rates', {
      display_name: 'TVA', description: 'TVA France 20 %', jurisdiction: 'FR', country: 'FR', percentage: 20,
      inclusive: false, tax_type: 'vat', metadata: { capj: 'tva-fr-20' },
    })).id as string;
    return taxRateId;
  }
  async function stripeCustomer(c: OrgCtx): Promise<string> {
    if (c.org.stripe_customer_id) return c.org.stripe_customer_id;
    const cus = await stripe!.post('/customers', { name: c.org.name, email: c.user.email, metadata: { org_id: c.org.id } }, `capj-client-org-${c.org.id}`);
    await run('UPDATE orgs SET stripe_customer_id = ? WHERE id = ?', cus.id, c.org.id);
    return cus.id as string;
  }
  // Recopie l'état d'un abonnement Stripe dans l'organisation (offre, rythme, échéance, résiliation, statut).
  async function syncSubscription(sub: StripeObject): Promise<void> {
    const org = await one<OrgRow>('SELECT * FROM orgs WHERE id = ? OR stripe_customer_id = ? ORDER BY (id = ?) DESC LIMIT 1',
      Number(sub.metadata?.org_id) || 0, customerId(sub.customer) ?? '', Number(sub.metadata?.org_id) || 0);
    if (!org) return;
    if (sub.status === 'incomplete') return; // premier paiement pas encore abouti
    const end = subPeriodEnd(sub);
    if (['canceled', 'incomplete_expired', 'unpaid'].includes(sub.status)) {
      if (org.stripe_subscription_id && org.stripe_subscription_id !== sub.id) return; // ancien abonnement, déjà remplacé
      // Fin d'un abonnement payant : retour à l'offre Gratuit (plus de lecture seule). Au-delà de ses
      // limites, l'organisation garde tout mais ne peut plus ajouter de membre ni de projet actif.
      await run("UPDATE orgs SET plan = 'demarrage', sub_status = 'free', cancel_at_period_end = 0, stripe_status = ?, period_end = NULL, renewal_notice_for = NULL WHERE id = ?",
        sub.status, org.id);
      return;
    }
    const price = sub.items?.data?.[0]?.price;
    const plan = price?.metadata?.capj_plan;
    const cycle = price?.metadata?.capj_cycle;
    await run(`UPDATE orgs SET plan = COALESCE(?, plan), billing_cycle = COALESCE(?, billing_cycle), sub_status = 'active', period_end = ?,
      cancel_at_period_end = ?, stripe_subscription_id = ?, stripe_status = ? WHERE id = ?`,
      D.isPlanKey(plan) && plan !== 'essai' ? plan : null, cycle === 'mensuel' || cycle === 'annuel' ? cycle : null, end,
      sub.cancel_at_period_end || sub.cancel_at ? 1 : 0, sub.id, sub.status, org.id);
  }
  // Facture payée : gardée avec son numéro et son PDF officiels (émis par Stripe).
  async function recordInvoice(inv: StripeObject): Promise<void> {
    if (!invoiceSubscription(inv) || !inv.total) return; // facture à 0 € (début d'essai) : rien à garder
    const org = await one<OrgRow>('SELECT * FROM orgs WHERE stripe_customer_id = ?', customerId(inv.customer) ?? '');
    if (!org) return;
    await run(`INSERT INTO invoices (org_id, number, plan, cycle, amount_ht, stripe_invoice_id, pdf_url) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT (stripe_invoice_id) DO UPDATE SET pdf_url = EXCLUDED.pdf_url`,
      org.id, inv.number || inv.id, org.plan, org.billing_cycle, (inv.subtotal_excluding_tax ?? inv.subtotal ?? 0) / 100, inv.id, inv.invoice_pdf || inv.hosted_invoice_url || null);
  }
  async function orgAdmins(orgId: number) {
    return all<{ email: string; name: string }>("SELECT u.email, u.name FROM users u JOIN members m ON m.user_id = u.id WHERE m.org_id = ? AND m.role = 'admin'", orgId);
  }
  async function handleStripeEvent(event: StripeObject): Promise<void> {
    const obj = event.data?.object ?? {};
    switch (event.type) {
      case 'checkout.session.completed':
        if (obj.mode === 'subscription' && obj.subscription) await syncSubscription(await stripe!.get(`/subscriptions/${customerId(obj.subscription)}`));
        break;
      case 'customer.subscription.created': case 'customer.subscription.updated': case 'customer.subscription.deleted':
      case 'customer.subscription.paused': case 'customer.subscription.resumed':
        // État relu chez Stripe : les événements peuvent arriver dans le désordre.
        await syncSubscription(await stripe!.get(`/subscriptions/${obj.id}`));
        break;
      case 'invoice.paid':
        await recordInvoice(obj);
        break;
      case 'invoice.payment_failed': {
        const org = await one<OrgRow>('SELECT * FROM orgs WHERE stripe_customer_id = ?', customerId(obj.customer) ?? '');
        if (!org || (obj.attempt_count ?? 1) > 1) break; // un seul e-mail par facture ; Stripe relance ensuite lui-même
        for (const a of await orgAdmins(org.id)) {
          await sendMail(a.email, `CapJ : le paiement de l'abonnement de « ${org.name} » n'est pas passé`,
            `Bonjour ${a.name},\n\nLe prélèvement de ${((obj.amount_due ?? 0) / 100).toFixed(2)} € TTC pour l'abonnement CapJ de « ${org.name} » a été refusé.\n\n`
            + `Nous réessaierons automatiquement dans les prochains jours. Pour éviter l'interruption du service, mettez à jour votre moyen de paiement : `
            + `${baseUrl}/abonnement (bouton « Moyen de paiement et factures »).\n\nL'équipe CapJ`);
        }
        break;
      }
    }
  }

  // Webhook Stripe : signé par Stripe (pas de session ni d'en-tête CSRF), chaque événement traité une seule fois.
  router.add('POST', '/api/stripe/webhook', async (ctx) => {
    if (!stripe || !stripeWebhookSecret) fail(404, 'Route inconnue.');
    let event: StripeObject;
    try { event = verifyWebhook(ctx.raw ?? Buffer.alloc(0), ctx.req.headers['stripe-signature'] as string | undefined, stripeWebhookSecret, now()); } catch (e) { fail(400, (e as Error).message); }
    if (!await one("INSERT INTO stripe_events (id, type) VALUES (?, ?) ON CONFLICT DO NOTHING RETURNING id", String(event.id), String(event.type))) return { received: true };
    try { await handleStripeEvent(event); } catch (e) {
      await run('DELETE FROM stripe_events WHERE id = ?', String(event.id)); // Stripe renverra l'événement
      throw e;
    }
    return { received: true };
  });
  // Abonnement et facturation : réservés aux admins (consultation comprise).
  router.add('GET', '/api/org/billing', async (ctx) => {
    const c = requireAdmin(await requireOrg(ctx));
    const plans = Object.entries(D.PLANS).filter(([k]) => D.isOfferedPlan(k as PlanKey)).map(([k]) => ({ key: k, ...planInfo(k as PlanKey), annual: D.planPrice(k as PlanKey, 'annuel'), recommended: k === D.RECOMMENDED_PLAN }));
    return {
      plan: c.org.plan, plan_label: D.PLANS[c.org.plan].label, billing_cycle: c.org.billing_cycle, sub_status: c.org.sub_status, trial_ends_at: c.org.trial_ends_at, read_only: isReadOnly(c.org),
      purge_at: isReadOnly(c.org) ? readOnlySince(c.org) + D.READONLY_RETENTION_DAYS * DAY : null,
      period_end: c.org.period_end, cancel_at_period_end: !!c.org.cancel_at_period_end,
      plans, usage: await orgUsage(c.org.id), paiement,
      payment_issue: c.org.stripe_status === 'past_due', can_manage_payment: !!(stripe && c.org.stripe_customer_id),
      invoices: await all('SELECT id, number, plan, cycle, amount_ht, created_at, pdf_url FROM invoices WHERE org_id = ? ORDER BY id DESC', c.org.id),
    };
  });

  router.add('POST', '/api/org/billing/subscribe', async (ctx) => {
    const c = requireAdmin(await requireOrg(ctx));
    if (beta) fail(503, "Le paiement en ligne arrive bientôt. En attendant, votre accès reste gratuit.", { code: 'BETA' });
    const { plan, cycle = 'mensuel', card } = ctx.body;
    if (stripe && c.org.stripe_status === 'past_due') fail(409, "Un paiement est en attente : mettez d'abord à jour votre moyen de paiement.");
    if (!D.isPlanKey(plan) || !D.isOfferedPlan(plan)) fail(400, 'Offre inconnue.');
    if (!D.isPaidPlan(plan)) fail(400, "L'offre Gratuit ne se souscrit pas : pour y revenir, résiliez votre abonnement (votre offre payante reste active jusqu'à son échéance).", { code: 'FREE_PLAN' });
    if (cycle !== 'mensuel' && cycle !== 'annuel') fail(400, 'Rythme de paiement inconnu.');
    const u = await orgUsage(c.org.id);
    const p = D.PLANS[plan];
    if (u.members > p.members) fail(409, `Vous avez ${u.members} membres : l'offre ${p.label} en permet ${p.members}.`);
    if (u.projects > p.projects) fail(409, `Vous avez ${u.projects} projets actifs : l'offre ${p.label} en permet ${p.projects}. Archivez-en d'abord.`);
    if (stripe) return viaStripe(async () => {
      const price = await stripePrice(plan, cycle);
      // Abonnement en cours : changement d'offre immédiat, différence facturée (ou créditée) au prorata.
      if (c.org.stripe_subscription_id && c.org.sub_status === 'active') {
        const sub = await stripe.get(`/subscriptions/${c.org.stripe_subscription_id}`);
        const updated = await stripe.post(`/subscriptions/${sub.id}`, {
          items: [{ id: sub.items.data[0].id, price }], proration_behavior: 'always_invoice',
          payment_behavior: 'error_if_incomplete', cancel_at_period_end: false,
        });
        await syncSubscription(updated);
        return { ok: true };
      }
      // Sinon : page de paiement Stripe, premier prélèvement immédiat. (Le report à la fin de l'essai ne concerne plus
      // que d'éventuelles organisations restées à l'essai : il n'y en a plus depuis le 6 décembre 2026.)
      const trialEnd = c.org.sub_status === 'trial' && c.org.trial_ends_at - now() > 49 * 3600 * 1000 ? Math.floor(c.org.trial_ends_at / 1000) : undefined;
      const session = await stripe.post('/checkout/sessions', {
        mode: 'subscription', customer: await stripeCustomer(c), client_reference_id: String(c.org.id), locale: 'fr',
        // TALA reste le vendeur (TVA 20 % appliquée par CapJ) : le « Managed Payments » de Stripe (Stripe vendeur à notre
        // place, TVA de chaque pays gérée par Stripe, frais en plus) est activé par défaut sur les nouveaux comptes, on le coupe.
        managed_payments: { enabled: false },
        line_items: [{ price, quantity: 1 }],
        subscription_data: { metadata: { org_id: c.org.id }, default_tax_rates: [await stripeTaxRate()], trial_end: trialEnd },
        metadata: { org_id: c.org.id },
        billing_address_collection: 'required', customer_update: { address: 'auto', name: 'auto' }, tax_id_collection: { enabled: true },
        success_url: `${baseUrl}/abonnement?paiement=ok&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${baseUrl}/abonnement?paiement=annule`,
      });
      return { url: session.url };
    });
    // Cartes de test (comme Stripe) : 4242… acceptée, 4000 0000 0000 0002 refusée.
    const digits = String(card || '').replace(/\s/g, '');
    if (digits === '4000000000000002') fail(402, 'Paiement refusé par la banque. Essayez une autre carte.');
    if (digits !== '4242424242424242') fail(400, 'Mode démonstration : utilisez la carte de test 4242 4242 4242 4242.');
    const amount = D.planPrice(plan, cycle);
    await tx(async () => {
      // Une nouvelle période commence (changement d'offre immédiat) ; une résiliation en cours est annulée.
      await run("UPDATE orgs SET plan = ?, billing_cycle = ?, sub_status = 'active', period_end = ?, cancel_at_period_end = 0, renewal_notice_for = NULL WHERE id = ?",
        plan, cycle, D.addPeriod(now(), cycle), c.org.id);
      const n = (await count('SELECT COUNT(*) n FROM invoices')) + 1;
      await run('INSERT INTO invoices (org_id, number, plan, cycle, amount_ht) VALUES (?,?,?,?,?)', c.org.id, `F${new Date(now()).getFullYear()}-${String(n).padStart(5, '0')}`, plan, cycle, amount);
    });
    return { ok: true };
  });

  // Résiliation : sans frais, effective à la fin de la période déjà payée (pas de remboursement au prorata).
  router.add('POST', '/api/org/billing/cancel', async (ctx) => {
    const c = requireAdmin(await requireOrg(ctx));
    if (c.org.sub_status !== 'active' || !c.org.period_end) fail(409, "Aucun abonnement en cours à résilier.");
    if (stripe && c.org.stripe_subscription_id) {
      const sub = await viaStripe(() => stripe.post(`/subscriptions/${c.org.stripe_subscription_id}`, { cancel_at_period_end: true }));
      await syncSubscription(sub);
      return { ok: true, effective_at: subPeriodEnd(sub) ?? c.org.period_end };
    }
    await run('UPDATE orgs SET cancel_at_period_end = 1 WHERE id = ?', c.org.id);
    return { ok: true, effective_at: c.org.period_end };
  });
  router.add('POST', '/api/org/billing/resume', async (ctx) => {
    const c = requireAdmin(await requireOrg(ctx));
    if (c.org.sub_status !== 'active') fail(409, "Aucun abonnement en cours.");
    if (stripe && c.org.stripe_subscription_id) {
      await syncSubscription(await viaStripe(() => stripe.post(`/subscriptions/${c.org.stripe_subscription_id}`, { cancel_at_period_end: false })));
      return { ok: true };
    }
    await run('UPDATE orgs SET cancel_at_period_end = 0 WHERE id = ?', c.org.id);
    return { ok: true };
  });
  // Retour de la page de paiement Stripe : l'abonnement est relu tout de suite, sans attendre le webhook.
  router.add('POST', '/api/org/billing/confirm', async (ctx) => {
    const c = requireAdmin(await requireOrg(ctx));
    if (!stripe) fail(404, 'Route inconnue.');
    const id = String(ctx.body.session_id || '');
    if (!/^cs_[A-Za-z0-9_]{10,200}$/.test(id)) fail(400, 'Session de paiement inconnue.');
    const session = await viaStripe(() => stripe.get(`/checkout/sessions/${id}`));
    if (Number(session.metadata?.org_id) !== c.org.id) fail(404, 'Session de paiement inconnue.');
    if (session.status !== 'complete' || !session.subscription) return { ok: false };
    await syncSubscription(await viaStripe(() => stripe.get(`/subscriptions/${customerId(session.subscription)}`)));
    return { ok: true };
  });
  // Portail client Stripe : carte bancaire, adresse de facturation, factures.
  router.add('POST', '/api/org/billing/portal', async (ctx) => {
    const c = requireAdmin(await requireOrg(ctx));
    if (!stripe || !c.org.stripe_customer_id) fail(409, "Aucun moyen de paiement enregistré pour l'instant.");
    const session = await viaStripe(() => stripe.post('/billing_portal/sessions', { customer: c.org.stripe_customer_id, return_url: `${baseUrl}/abonnement`, locale: 'fr' }));
    return { url: session.url };
  });

  router.add('GET', '/api/org/invoices/:id', async (ctx) => {
    const c = requireAdmin(await requireOrg(ctx));
    const inv = await one<InvoiceRow>('SELECT * FROM invoices WHERE id = ? AND org_id = ?', Number(ctx.params.id), c.org.id);
    if (!inv) fail(404, 'Facture introuvable.');
    if (inv.pdf_url) { // facture officielle émise par Stripe
      ctx.res.writeHead(302, { Location: inv.pdf_url, ...SECURITY_HEADERS });
      ctx.res.end();
      return undefined;
    }
    const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
    const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (ch) => ENTITIES[ch]);
    const tva = +(inv.amount_ht * 0.2).toFixed(2);
    const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Facture ${esc(inv.number)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;color:#15253E}table{width:100%;border-collapse:collapse}td,th{padding:8px;border-bottom:1px solid #ddd;text-align:left}.r{text-align:right}</style>
<h1>Facture ${esc(inv.number)}</h1><p>Date : ${esc(inv.created_at.slice(0, 10))}<br>Client : ${esc(c.org.name)}</p>
<p><em>Document de démonstration — l'émetteur, ses mentions légales (SIREN, TVA intracommunautaire) et la facturation réelle seront gérés par le prestataire de paiement.</em></p>
<table><tr><th>Désignation</th><th class="r">Montant HT</th></tr><tr><td>Abonnement CapJ – offre ${esc(D.PLANS[inv.plan].label)} (${esc(inv.cycle)})</td><td class="r">${inv.amount_ht.toFixed(2)} €</td></tr>
<tr><td>TVA 20 %</td><td class="r">${tva.toFixed(2)} €</td></tr><tr><th>Total TTC</th><th class="r">${(inv.amount_ht + tva).toFixed(2)} €</th></tr></table></html>`;
    ctx.res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS });
    ctx.res.end(html);
    return undefined;
  });

  // ===================================================================
  // PROJETS
  // ===================================================================
  // ---------- Caps ----------
  async function projectCaps(p: ProjectRow): Promise<CapRow[]> {
    return D.sortCaps(await all<CapRow>('SELECT * FROM caps WHERE project_id = ? AND org_id = ?', p.id, p.org_id));
  }
  // La date cible du projet est un engagement : elle ne bouge jamais toute seule.
  // La fin prévue est la date du dernier cap ; si elle dépasse la date cible, on alerte (sans bloquer).
  function endDate(p: ProjectRow, caps: CapRow[]): string { return caps.at(-1)?.target_date ?? p.target_date; }
  const overrunDays = (p: ProjectRow, end: string) => Math.max(0, D.daysUntil(end, p.target_date));
  async function firstColumnId(projectId: number): Promise<number> {
    return (await one<{ id: number }>('SELECT id FROM columns WHERE project_id = ? AND folded = 0 ORDER BY position LIMIT 1', projectId))?.id ?? fail(409, "Le projet n'a aucune colonne.");
  }
  async function capLabel(capId: number | null): Promise<string> {
    if (capId === null) return 'Réserve'; // libellé affiché de la réserve (backlog dans le code)
    return (await one<{ name: string }>('SELECT name FROM caps WHERE id = ?', capId))?.name ?? 'Cap supprimé';
  }
  // Change le cap d'un ticket, avec son historique. Vers le backlog : le ticket repart de la première colonne.
  async function moveToCap(t: TicketRow, capId: number | null, userId: number): Promise<void> {
    if (t.cap_id === capId) return;
    await run('INSERT INTO history (org_id, ticket_id, user_id, field, old_value, new_value) VALUES (?,?,?,?,?,?)', t.org_id, t.id, userId, 'cap', await capLabel(t.cap_id), await capLabel(capId));
    if (capId === null) await run('UPDATE tickets SET cap_id = NULL, column_id = ?, done_at = NULL WHERE id = ?', await firstColumnId(t.project_id), t.id);
    else await run('UPDATE tickets SET cap_id = ? WHERE id = ?', capId, t.id);
  }

  async function projectSummary(p: ProjectRow) {
    const today = D.todayIso(new Date(now()));
    // Le compte à rebours et l'avancement portent sur le cap en cours ; la date du projet est celle du dernier cap.
    const allCaps = await projectCaps(p);
    const cap = D.activeCap(allCaps);
    const target = cap?.target_date ?? p.target_date;
    const end = endDate(p, allCaps);
    const stats = (await one<{ total: number; done: number | null }>(`SELECT COUNT(*) total, SUM(CASE WHEN c.is_done = 1 THEN 1 ELSE 0 END) done FROM tickets t JOIN columns c ON c.id = t.column_id WHERE t.project_id = ? AND t.cap_id = ? AND t.deleted_at IS NULL AND c.in_scope = 1`, p.id, cap?.id ?? -1)) ?? { total: 0, done: 0 };
    const tomorrow = D.iso(new Date(new Date(today + 'T00:00:00Z').getTime() + DAY));
    return {
      id: p.id, name: p.name, description: p.description, start_date: p.start_date, target_date: p.target_date, archived: !!p.archived,
      active_cap: cap ? { id: cap.id, name: cap.name, target_date: cap.target_date } : null,
      end_date: end, overrun_days: overrunDays(p, end), // fin prévue (dernier cap) et dépassement de la date cible
      days_left: D.daysUntil(target, today),
      workdays_left: D.workdaysBetween(tomorrow, target, p).length + (D.isWorkday(today, p) && today <= target ? 1 : 0),
      done: stats.done || 0, total: stats.total || 0,
      pct: stats.total ? Math.round(((stats.done || 0) / stats.total) * 100) : 0,
    };
  }
  const validDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
  function validWorkdays(w: unknown): string {
    const arr = String(w).split(',').map(Number);
    if (!arr.length || arr.some((n) => !(n >= 1 && n <= 7))) fail(400, 'Jours ouvrés invalides.');
    return [...new Set(arr)].sort().join(',');
  }
  async function checkProjectLimit(org: OrgRow, extra = 1): Promise<void> {
    const limit = limitsOf(org).projects;
    if ((await orgUsage(org.id)).projects + extra > limit) fail(402, `Votre offre ${limitsOf(org).label} est limitée à ${limit} projet${limit > 1 ? 's' : ''} actif${limit > 1 ? 's' : ''}. Archivez un projet ou changez d'offre.`, { code: 'PLAN_LIMIT' });
  }
  async function createStructure(projectId: number, orgId: number, tpl: Omit<D.Template, 'label'>): Promise<void> {
    for (const [i, col] of tpl.columns.entries()) await run('INSERT INTO columns (org_id, project_id, name, position, in_scope, is_done, is_wip, folded, wip_limit) VALUES (?,?,?,?,?,?,?,?,?)', orgId, projectId, col.name, i, col.in_scope ? 1 : 0, col.is_done ? 1 : 0, col.is_wip ? 1 : 0, col.folded ? 1 : 0, col.wip_limit ?? null);
    for (const d of tpl.domains) await run('INSERT INTO domains (org_id, project_id, name, decider_id) VALUES (?,?,?,?)', orgId, projectId, typeof d === 'string' ? d : d.name, typeof d === 'string' ? null : d.decider_id ?? null);
    for (const t of tpl.types) await run('INSERT INTO ticket_types (org_id, project_id, name) VALUES (?,?,?)', orgId, projectId, t);
  }

  router.add('GET', '/api/projects', async (ctx) => {
    const c = await requireOrg(ctx);
    const rows = await all<ProjectRow>('SELECT * FROM projects WHERE org_id = ? AND deleted_at IS NULL ORDER BY archived, target_date', c.org.id);
    return { projects: await Promise.all(rows.map(projectSummary)), templates: Object.entries(D.TEMPLATES).map(([key, t]) => ({ key, label: t.label })) };
  });

  router.add('POST', '/api/projects', async (ctx) => {
    const c = requireWritable(await requireOrg(ctx));
    if (!c.user.email_verified) fail(403, 'Confirmez votre adresse e-mail avant de créer votre premier projet.', { code: 'EMAIL_NOT_VERIFIED' });
    const b = ctx.body;
    const name = String(b.name || '').trim();
    if (!name) fail(400, 'Donnez un nom au projet.');
    const start = b.start_date || D.todayIso(new Date(now()));
    if (!validDate(start) || !validDate(b.target_date)) fail(400, 'Dates invalides (format AAAA-MM-JJ).');
    if (b.target_date < start) fail(400, 'La date cible doit suivre la date de début.');
    const tpl = D.TEMPLATES[b.template || 'vierge'];
    if (!tpl) fail(400, 'Modèle inconnu.');
    await checkProjectLimit(c.org);
    const id = await tx(async () => {
      const r = await run('INSERT INTO projects (org_id, name, description, start_date, target_date, workdays, rules) VALUES (?,?,?,?,?,?,?)',
        c.org.id, name.slice(0, 120), String(b.description || '').slice(0, 500), start, b.target_date, b.workdays ? validWorkdays(b.workdays) : '1,2,3,4,5', D.DEFAULT_RULES);
      const pid = Number(r.lastInsertRowid);
      await createStructure(pid, c.org.id, tpl);
      await run('INSERT INTO caps (org_id, project_id, name, target_date) VALUES (?,?,?,?)', c.org.id, pid, 'Cap 1', b.target_date);
      return pid;
    });
    return { id };
  });

  // Dupliquer : structure seule (colonnes, domaines, types, règles), sans tickets ni décisions.
  router.add('POST', '/api/projects/:id/duplicate', async (ctx) => {
    const c = await requireProject(ctx, ctx.params.id);
    requireWritable(c);
    await checkProjectLimit(c.org);
    const p = c.project;
    const id = await tx(async () => {
      const r = await run('INSERT INTO projects (org_id, name, description, start_date, target_date, workdays, exclude_holidays, wip_per_person, rules) VALUES (?,?,?,?,?,?,?,?,?)',
        p.org_id, String(ctx.body.name || `${p.name} (copie)`).slice(0, 120), p.description, p.start_date, p.target_date, p.workdays, p.exclude_holidays, p.wip_per_person, p.rules);
      const pid = Number(r.lastInsertRowid);
      await createStructure(pid, p.org_id, {
        columns: await all<ColumnRow>('SELECT * FROM columns WHERE project_id = ? ORDER BY position', p.id),
        domains: await all<{ name: string; decider_id: number | null }>('SELECT name, decider_id FROM domains WHERE project_id = ?', p.id),
        types: (await all<{ name: string }>('SELECT name FROM ticket_types WHERE project_id = ?', p.id)).map((t) => t.name),
      });
      for (const cap of await projectCaps(p)) await run('INSERT INTO caps (org_id, project_id, name, description, target_date) VALUES (?,?,?,?,?)', p.org_id, pid, cap.name, cap.description, cap.target_date);
      return pid;
    });
    return { id };
  });

  // Tableau complet d'un projet.
  router.add('GET', '/api/projects/:id', async (ctx) => {
    const c = await requireProject(ctx, ctx.params.id);
    const p = c.project;
    await touchMember(p.org_id, c.user.id);
    const columns = await all<ColumnRow>('SELECT * FROM columns WHERE project_id = ? AND org_id = ? ORDER BY position', p.id, p.org_id);
    const tickets = await all<TicketRow>('SELECT * FROM tickets WHERE project_id = ? AND org_id = ? AND deleted_at IS NULL ORDER BY position', p.id, p.org_id);
    const members = await all('SELECT u.id, u.name, m.role FROM members m JOIN users u ON u.id = m.user_id WHERE m.org_id = ? ORDER BY u.name', p.org_id);
    const colById = new Map(columns.map((col) => [col.id, col]));
    // Caps avec leur avancement et leur courbe ; l'alerte affichée en tête du projet porte sur le cap en cours.
    const capRows = await projectCaps(p);
    const active = D.activeCap(capRows);
    const caps = capRows.map((cap) => {
      const own = tickets.filter((t) => t.cap_id === cap.id && colById.get(t.column_id)?.in_scope);
      return { ...cap, start_date: D.capStart(p.start_date, capRows, cap.id), total: own.length, done: own.filter((t) => colById.get(t.column_id)?.is_done).length, active: cap.id === active?.id };
    });
    const today = D.todayIso(new Date(now()));
    const burndowns = Object.fromEntries(caps.map((cap) => [cap.id, D.burndown(
      { ...p, start_date: cap.start_date, target_date: cap.target_date, end_date: cap.closed_at ? D.closedDay(cap.closed_at) : undefined },
      tickets.filter((t) => t.cap_id === cap.id).map((t) => ({ created_at: t.created_at, done_at: t.done_at, in_scope: colById.get(t.column_id)?.in_scope })), today)]));
    // Alertes « en cours » (jamais bloquantes).
    const wipCols = new Set(columns.filter((col) => col.is_wip).map((col) => col.id));
    const perPerson: Record<number, number> = {};
    for (const t of tickets) if (t.assignee_id && wipCols.has(t.column_id)) perPerson[t.assignee_id] = (perPerson[t.assignee_id] || 0) + 1;
    const filters = await one('SELECT data FROM user_filters WHERE user_id = ? AND project_id = ?', c.user.id, p.id);
    const attachmentCounts: Record<number, number> = {};
    for (const r of await all<{ ticket_id: number; n: number }>('SELECT ticket_id, COUNT(*) n FROM attachments WHERE project_id = ? AND inline = 0 GROUP BY ticket_id', p.id)) attachmentCounts[r.ticket_id] = r.n;
    const commentCounts: Record<number, number> = {};
    for (const r of await all<{ ticket_id: number; n: number }>('SELECT ticket_id, COUNT(*) n FROM comments WHERE project_id = ? AND org_id = ? GROUP BY ticket_id', p.id, p.org_id)) commentCounts[r.ticket_id] = r.n;
    return {
      project: { ...p, archived: !!p.archived, exclude_holidays: !!p.exclude_holidays },
      summary: await projectSummary(p), burndowns, caps, active_cap_id: active?.id ?? null, columns, tickets, members,
      domains: await all('SELECT * FROM domains WHERE project_id = ? AND org_id = ? ORDER BY name', p.id, p.org_id),
      types: await all('SELECT * FROM ticket_types WHERE project_id = ? AND org_id = ? ORDER BY id', p.id, p.org_id),
      wip: { per_person: perPerson, limit: p.wip_per_person },
      attachment_counts: attachmentCounts, comment_counts: commentCounts,
      role: c.role, me: c.user.id, read_only: isReadOnly(c.org) || !!p.archived,
      filters: filters ? JSON.parse(filters.data) : null,
    };
  });

  router.add('PATCH', '/api/projects/:id', async (ctx) => {
    const c = await requireProject(ctx, ctx.params.id);
    requireWritable(c);
    const b = ctx.body; const p = c.project;
    // Un projet archivé n'accepte qu'une chose : être désarchivé.
    if (p.archived && !(b.archived === false && Object.keys(b).length === 1)) fail(409, 'Projet archivé : désarchivez-le pour le modifier.');
    if (b.archived === false && p.archived) await checkProjectLimit(c.org);
    const sets: string[] = []; const vals: Param[] = [];
    const set = (col: string, v: Param) => { sets.push(`${col} = ?`); vals.push(v); };
    if (b.name !== undefined) { const n = String(b.name).trim(); if (!n) fail(400, 'Le nom est obligatoire.'); set('name', n.slice(0, 120)); }
    if (b.description !== undefined) set('description', String(b.description).slice(0, 500));
    // Date cible = engagement du projet ; la fin prévue, elle, découle des caps.
    const start = b.start_date ?? p.start_date, target = b.target_date ?? p.target_date;
    if (b.start_date !== undefined || b.target_date !== undefined) {
      if (!validDate(start) || !validDate(target)) fail(400, 'Dates invalides.');
      if (target < start) fail(400, 'La date cible doit suivre la date de début.');
      const first = (await projectCaps(p))[0];
      if (first && first.target_date < start) fail(400, 'La date de début doit précéder la date du premier cap.');
      set('start_date', start); set('target_date', target);
    }
    if (b.workdays !== undefined) set('workdays', validWorkdays(b.workdays));
    if (b.exclude_holidays !== undefined) set('exclude_holidays', b.exclude_holidays ? 1 : 0);
    if (b.wip_per_person !== undefined) { const n = Number(b.wip_per_person); if (!(n >= 1 && n <= 20)) fail(400, 'Limite « en cours » entre 1 et 20.'); set('wip_per_person', n); }
    if (b.rules !== undefined) set('rules', String(b.rules).slice(0, 20000));
    if (b.archived !== undefined) set('archived', b.archived ? 1 : 0);
    if (sets.length) await run(`UPDATE projects SET ${sets.join(', ')} WHERE id = ? AND org_id = ?`, ...vals, p.id, p.org_id);
    broadcast(p.id, { type: 'changed', by: c.user.id });
    return { ok: true };
  });

  // Suppression (admin) : il faut retaper le nom ; corbeille 30 jours (RG-07).
  router.add('DELETE', '/api/projects/:id', async (ctx) => {
    const c = await requireProject(ctx, ctx.params.id);
    if (!c.isAdmin) fail(403, 'Seul un admin peut supprimer un projet.');
    if (String(ctx.body.confirm_name || '').trim() !== c.project.name) fail(400, 'Retapez exactement le nom du projet pour confirmer.');
    await run('UPDATE projects SET deleted_at = ? WHERE id = ?', now(), c.project.id);
    broadcast(c.project.id, { type: 'deleted', by: c.user.id });
    return { ok: true };
  });

  router.add('GET', '/api/trash', async (ctx) => {
    const c = requireAdmin(await requireOrg(ctx));
    return { projects: (await all('SELECT id, name, deleted_at FROM projects WHERE org_id = ? AND deleted_at IS NOT NULL ORDER BY deleted_at DESC', c.org.id)).map((p) => ({ ...p, purge_at: p.deleted_at + TRASH_MS })) };
  });

  router.add('POST', '/api/trash/:id/restore', async (ctx) => {
    const c = requireWritable(requireAdmin(await requireOrg(ctx)));
    const p = await one<ProjectRow>('SELECT * FROM projects WHERE id = ? AND org_id = ? AND deleted_at IS NOT NULL', Number(ctx.params.id), c.org.id);
    if (!p) fail(404, 'Projet introuvable dans la corbeille.');
    if (!p.archived) await checkProjectLimit(c.org);
    await run('UPDATE projects SET deleted_at = NULL WHERE id = ?', p.id);
    return { ok: true };
  });

  async function purgeTrash(): Promise<number> {
    const old = await all('SELECT id FROM projects WHERE deleted_at IS NOT NULL AND deleted_at < ?', now() - TRASH_MS);
    for (const p of old) await tx(async () => {
      await run('DELETE FROM history WHERE ticket_id IN (SELECT id FROM tickets WHERE project_id = ?)', p.id);
      await run('DELETE FROM user_filters WHERE project_id = ?', p.id);
      await run('DELETE FROM projects WHERE id = ?', p.id); // cascade : colonnes, tickets, domaines, types, décisions
    });
    return old.length;
  }

  // ---------- Filtres mémorisés par utilisateur ----------
  router.add('PUT', '/api/projects/:id/filters', async (ctx) => {
    const c = await requireProject(ctx, ctx.params.id);
    const data = JSON.stringify(ctx.body || {}).slice(0, 2000);
    await run('INSERT INTO user_filters (user_id, project_id, data) VALUES (?,?,?) ON CONFLICT(user_id, project_id) DO UPDATE SET data = excluded.data', c.user.id, c.project.id, data);
    return { ok: true };
  });

  // ---------- Colonnes ----------
  router.add('POST', '/api/projects/:id/columns', async (ctx) => {
    const c = await requireProject(ctx, ctx.params.id, { write: true });
    const name = String(ctx.body.name || '').trim();
    if (!name) fail(400, 'Nom de colonne obligatoire.');
    const pos = (await one<{ p: number }>('SELECT COALESCE(MAX(position), -1) + 1 p FROM columns WHERE project_id = ? AND folded = 0', c.project.id))?.p ?? 0;
    await run('UPDATE columns SET position = position + 1 WHERE project_id = ? AND position >= ?', c.project.id, pos);
    await run('INSERT INTO columns (org_id, project_id, name, position, in_scope) VALUES (?,?,?,?,?)', c.project.org_id, c.project.id, name.slice(0, 40), pos, ctx.body.in_scope === false ? 0 : 1);
    broadcast(c.project.id, { type: 'changed', by: c.user.id });
    return { ok: true };
  });

  router.add('PATCH', '/api/columns/:id', async (ctx) => {
    const c = await requireChild<ColumnRow>(ctx, 'columns', ctx.params.id, { write: true });
    const b = ctx.body;
    if (b.name !== undefined) { const n = String(b.name).trim(); if (!n) fail(400, 'Nom obligatoire.'); await run('UPDATE columns SET name = ? WHERE id = ?', n.slice(0, 40), c.row.id); }
    if (b.wip_limit !== undefined) await run('UPDATE columns SET wip_limit = ? WHERE id = ?', b.wip_limit ? Math.max(1, Number(b.wip_limit)) : null, c.row.id);
    if (b.in_scope !== undefined) await run('UPDATE columns SET in_scope = ? WHERE id = ?', b.in_scope ? 1 : 0, c.row.id);
    if (b.is_wip !== undefined) await run('UPDATE columns SET is_wip = ? WHERE id = ?', b.is_wip ? 1 : 0, c.row.id);
    if (b.folded !== undefined) await run('UPDATE columns SET folded = ? WHERE id = ?', b.folded ? 1 : 0, c.row.id);
    broadcast(c.project.id, { type: 'changed', by: c.user.id });
    return { ok: true };
  });

  router.add('PUT', '/api/projects/:id/columns/order', async (ctx) => {
    const c = await requireProject(ctx, ctx.params.id, { write: true });
    const ids = (ctx.body.ids || []).map(Number);
    const existing = (await all('SELECT id FROM columns WHERE project_id = ?', c.project.id)).map((r) => r.id);
    if (ids.length !== existing.length || !existing.every((id) => ids.includes(id))) fail(400, 'Ordre de colonnes invalide.');
    await tx(async () => { for (const [i, id] of ids.entries()) await run('UPDATE columns SET position = ? WHERE id = ? AND project_id = ?', i, id, c.project.id); });
    broadcast(c.project.id, { type: 'changed', by: c.user.id });
    return { ok: true };
  });

  router.add('DELETE', '/api/columns/:id', async (ctx) => {
    const c = await requireChild<ColumnRow>(ctx, 'columns', ctx.params.id, { write: true });
    if (await one('SELECT 1 FROM tickets WHERE column_id = ? AND deleted_at IS NULL', c.row.id)) fail(409, 'Videz la colonne avant de la supprimer.');
    if (c.row.is_done && (await count('SELECT COUNT(*) n FROM columns WHERE project_id = ? AND is_done = 1', c.project.id)) <= 1) fail(409, 'Le projet doit garder une colonne « Fait ».');
    if ((await count('SELECT COUNT(*) n FROM columns WHERE project_id = ?', c.project.id)) <= 2) fail(409, 'Un projet garde au moins deux colonnes.');
    await run('DELETE FROM tickets WHERE column_id = ?', c.row.id); // tickets déjà supprimés (corbeille courte)
    await run('DELETE FROM columns WHERE id = ?', c.row.id);
    broadcast(c.project.id, { type: 'changed', by: c.user.id });
    return { ok: true };
  });

  // ---------- Domaines et types ----------
  async function checkMemberOfProject(project: ProjectRow, userId: unknown): Promise<number | null> {
    if (userId === null || userId === undefined || userId === '') return null;
    if (!await membership(Number(userId), project.org_id)) fail(400, "Cette personne ne fait pas partie de l'organisation.");
    return Number(userId);
  }
  router.add('POST', '/api/projects/:id/domains', async (ctx) => {
    const c = await requireProject(ctx, ctx.params.id, { write: true });
    const name = String(ctx.body.name || '').trim();
    if (!name) fail(400, 'Nom de domaine obligatoire.');
    await run('INSERT INTO domains (org_id, project_id, name, decider_id) VALUES (?,?,?,?)', c.project.org_id, c.project.id, name.slice(0, 40), await checkMemberOfProject(c.project, ctx.body.decider_id));
    broadcast(c.project.id, { type: 'changed', by: c.user.id });
    return { ok: true };
  });
  router.add('PATCH', '/api/domains/:id', async (ctx) => {
    const c = await requireChild<DomainRow>(ctx, 'domains', ctx.params.id, { write: true });
    if (ctx.body.name !== undefined) { const n = String(ctx.body.name).trim(); if (!n) fail(400, 'Nom obligatoire.'); await run('UPDATE domains SET name = ? WHERE id = ?', n.slice(0, 40), c.row.id); }
    if (ctx.body.decider_id !== undefined) await run('UPDATE domains SET decider_id = ? WHERE id = ?', await checkMemberOfProject(c.project, ctx.body.decider_id), c.row.id);
    broadcast(c.project.id, { type: 'changed', by: c.user.id });
    return { ok: true };
  });
  router.add('DELETE', '/api/domains/:id', async (ctx) => {
    const c = await requireChild<DomainRow>(ctx, 'domains', ctx.params.id, { write: true });
    await run('UPDATE tickets SET domain_id = NULL WHERE domain_id = ?', c.row.id);
    await run('DELETE FROM domains WHERE id = ?', c.row.id);
    broadcast(c.project.id, { type: 'changed', by: c.user.id });
    return { ok: true };
  });
  router.add('POST', '/api/projects/:id/types', async (ctx) => {
    const c = await requireProject(ctx, ctx.params.id, { write: true });
    const name = String(ctx.body.name || '').trim();
    if (!name) fail(400, 'Nom de type obligatoire.');
    await run('INSERT INTO ticket_types (org_id, project_id, name) VALUES (?,?,?)', c.project.org_id, c.project.id, name.slice(0, 40));
    broadcast(c.project.id, { type: 'changed', by: c.user.id });
    return { ok: true };
  });
  router.add('PATCH', '/api/types/:id', async (ctx) => {
    const c = await requireChild<TicketTypeRow>(ctx, 'ticket_types', ctx.params.id, { write: true });
    const n = String(ctx.body.name || '').trim(); if (!n) fail(400, 'Nom obligatoire.');
    await run('UPDATE ticket_types SET name = ? WHERE id = ?', n.slice(0, 40), c.row.id);
    broadcast(c.project.id, { type: 'changed', by: c.user.id });
    return { ok: true };
  });
  router.add('DELETE', '/api/types/:id', async (ctx) => {
    const c = await requireChild<TicketTypeRow>(ctx, 'ticket_types', ctx.params.id, { write: true });
    await run('UPDATE tickets SET type_id = NULL WHERE type_id = ?', c.row.id);
    await run('DELETE FROM ticket_types WHERE id = ?', c.row.id);
    broadcast(c.project.id, { type: 'changed', by: c.user.id });
    return { ok: true };
  });

  // ===================================================================
  // CAPS (étapes datées d'un projet)
  // ===================================================================
  // Nom et date, rien d'autre. Un cap ne peut pas tomber avant le dernier cap clôturé.
  // current : date actuelle du cap modifié (on ne redemande pas de confirmer une date inchangée).
  async function validateCap(p: ProjectRow, b: Body, capId: number | null, current: string | null = null): Promise<{ name?: string; description?: string; target_date?: string }> {
    const out: { name?: string; description?: string; target_date?: string } = {};
    if (b.name !== undefined) out.name = String(b.name).trim().slice(0, 80) || fail(400, 'Donnez un nom au cap.');
    if (b.description !== undefined) {
      const d = String(b.description ?? '').trim();
      if (d.length > 1000) fail(400, 'La description du cap ne doit pas dépasser 1 000 caractères.');
      out.description = d;
    }
    if (b.target_date !== undefined) {
      if (!validDate(b.target_date)) fail(400, 'Date cible invalide (format AAAA-MM-JJ).');
      if (b.target_date < p.start_date) fail(400, 'La date du cap doit suivre le début du projet.');
      const lastClosed = (await projectCaps(p)).filter((x) => x.closed_at && x.id !== capId).at(-1);
      if (lastClosed && b.target_date <= lastClosed.target_date) fail(400, `La date doit suivre celle du dernier cap clôturé (${lastClosed.name}).`);
      // Garde-fou « la date d'abord » : un cap après la date cible du projet demande une confirmation explicite.
      if (b.target_date > p.target_date && b.target_date !== current && b.confirm_overrun !== true) {
        const n = D.daysUntil(b.target_date, p.target_date);
        fail(409, `Ce cap finit ${n} jour${n > 1 ? 's' : ''} après la date cible du projet. Confirmez pour décaler la fin prévue.`, { code: 'CAP_OVERRUN', days: n });
      }
      out.target_date = b.target_date;
    }
    return out;
  }

  router.add('POST', '/api/projects/:id/caps', async (ctx) => {
    const c = await requireProject(ctx, ctx.params.id, { write: true });
    const p = c.project;
    if (ctx.body.target_date === undefined) fail(400, 'Donnez une date cible au cap.');
    const v = await validateCap(p, ctx.body, null);
    const name = v.name ?? `Cap ${(await projectCaps(p)).length + 1}`;
    const r = await run('INSERT INTO caps (org_id, project_id, name, description, target_date) VALUES (?,?,?,?,?)', p.org_id, p.id, name, v.description ?? '', v.target_date!);
    broadcast(p.id, { type: 'changed', by: c.user.id });
    return { id: Number(r.lastInsertRowid) };
  });

  router.add('PATCH', '/api/caps/:id', async (ctx) => {
    const c = await requireChild<CapRow>(ctx, 'caps', ctx.params.id, { write: true });
    // Un cap clôturé est figé (nom, description, date) : il faut le rouvrir pour le modifier.
    if (c.row.closed_at) fail(409, 'Ce cap est clôturé : rouvrez-le pour le modifier.');
    const v = await validateCap(c.project, ctx.body, c.row.id, c.row.target_date);
    if (v.name !== undefined) await run('UPDATE caps SET name = ? WHERE id = ?', v.name, c.row.id);
    if (v.description !== undefined) await run('UPDATE caps SET description = ? WHERE id = ?', v.description, c.row.id);
    if (v.target_date !== undefined) await run('UPDATE caps SET target_date = ? WHERE id = ?', v.target_date, c.row.id);
    broadcast(c.project.id, { type: 'changed', by: c.user.id });
    return { ok: true };
  });

  // Supprimer un cap : ses tickets retournent au backlog. Un cap clôturé (bilan) et le seul cap ouvert restent.
  router.add('DELETE', '/api/caps/:id', async (ctx) => {
    const c = await requireChild<CapRow>(ctx, 'caps', ctx.params.id, { write: true });
    if (c.row.closed_at) fail(409, 'Un cap clôturé fait partie du bilan du projet : il ne se supprime pas.');
    const open = (await projectCaps(c.project)).filter((x) => !x.closed_at);
    if (open.length <= 1) fail(409, 'Gardez au moins un cap ouvert : changez plutôt sa date.');
    await tx(async () => {
      for (const t of await all<TicketRow>('SELECT * FROM tickets WHERE cap_id = ?', c.row.id)) await moveToCap(t, null, c.user.id);
      await run('DELETE FROM caps WHERE id = ?', c.row.id);
    });
    broadcast(c.project.id, { type: 'changed', by: c.user.id });
    return { ok: true };
  });

  // Clôturer le cap en cours : les tickets non faits vont au cap suivant ou au backlog ; le cap suivant démarre.
  // Clôturé avant sa date : le cap suivant est avancé d'autant de jours (même durée), sauf advance_next: false.
  // Ce qui a été déplacé est noté sur le cap, pour pouvoir le défaire si un admin le rouvre.
  router.add('POST', '/api/caps/:id/close', async (ctx) => {
    const c = await requireChild<CapRow>(ctx, 'caps', ctx.params.id, { write: true });
    const caps = await projectCaps(c.project);
    if (D.activeCap(caps)?.id !== c.row.id) fail(409, 'Seul le cap en cours peut être clôturé.');
    const dest = ctx.body.unfinished === 'backlog' ? 'backlog' : 'next';
    const next = caps.find((x) => !x.closed_at && x.id !== c.row.id) ?? null;
    const unfinished = await all<TicketRow>('SELECT t.* FROM tickets t JOIN columns col ON col.id = t.column_id WHERE t.cap_id = ? AND t.deleted_at IS NULL AND col.is_done = 0', c.row.id);
    if (dest === 'next' && !next && unfinished.length) fail(400, "Il n'y a pas de cap suivant : renvoyez les tickets en réserve ou ajoutez d'abord un cap.");
    const today = D.todayIso(new Date(now()));
    const gain = D.daysUntil(c.row.target_date, today);
    let shift = 0;
    if (gain > 0 && next && ctx.body.advance_next !== false) {
      let date = D.addDays(next.target_date, -gain);
      if (date <= today) date = D.addDays(today, 1);
      shift = D.daysUntil(next.target_date, date);
    }
    await tx(async () => {
      for (const t of unfinished) await moveToCap(t, dest === 'next' ? next!.id : null, c.user.id);
      if (shift > 0) await run('UPDATE caps SET target_date = ? WHERE id = ?', D.addDays(next!.target_date, -shift), next!.id);
      // Clôture anticipée : le cap finit aujourd'hui (le suivant commence demain) ; la date prévue reste pour le bilan.
      if (gain > 0) await run('UPDATE caps SET planned_target_date = target_date, target_date = ? WHERE id = ?', today, c.row.id);
      await run(`UPDATE caps SET closed_at = now(), left_count = ?, carried_ticket_ids = ?, carried_to_cap_id = ?, next_shift_days = ?, next_shift_cap_id = ?
        WHERE id = ?`, unfinished.length, JSON.stringify(unfinished.map((t) => t.id)), dest === 'next' ? next?.id ?? null : null,
        shift || null, shift ? next!.id : null, c.row.id);
    });
    broadcast(c.project.id, { type: 'changed', by: c.user.id });
    return { moved: unfinished.length, next_cap_id: next?.id ?? null, next_advanced_days: shift };
  });

  // Rouvrir un cap clôturé (admin) : seulement le dernier clôturé. Il redevient le cap en cours ; les tickets reportés
  // à sa clôture (et toujours au même endroit) y reviennent, et la date du cap suivant reprend sa valeur.
  router.add('POST', '/api/caps/:id/reopen', async (ctx) => {
    const c = await requireChild<CapRow>(ctx, 'caps', ctx.params.id, { write: true });
    if (!c.isAdmin) fail(403, 'Seul un admin peut rouvrir un cap.');
    if (!c.row.closed_at) fail(409, 'Ce cap est déjà ouvert.');
    const caps = await projectCaps(c.project);
    if (caps.filter((x) => x.closed_at).at(-1)?.id !== c.row.id) fail(409, 'Seul le dernier cap clôturé peut être rouvert.');
    let back = 0;
    await tx(async () => {
      await run(`UPDATE caps SET closed_at = NULL, left_count = NULL, carried_ticket_ids = NULL, carried_to_cap_id = NULL,
        next_shift_days = NULL, next_shift_cap_id = NULL, target_date = COALESCE(planned_target_date, target_date), planned_target_date = NULL
        WHERE id = ?`, c.row.id);
      const shifted = c.row.next_shift_cap_id ? caps.find((x) => x.id === c.row.next_shift_cap_id && !x.closed_at) : null;
      if (shifted && c.row.next_shift_days) await run('UPDATE caps SET target_date = ? WHERE id = ?', D.addDays(shifted.target_date, c.row.next_shift_days), shifted.id);
      let ids: number[] = [];
      try { ids = JSON.parse(c.row.carried_ticket_ids || '[]'); } catch { ids = []; }
      for (const id of ids) {
        const t = await one<TicketRow>('SELECT * FROM tickets WHERE id = ? AND project_id = ? AND deleted_at IS NULL', Number(id), c.project.id);
        if (t && t.cap_id === c.row.carried_to_cap_id) { await moveToCap(t, c.row.id, c.user.id); back++; }
      }
    });
    broadcast(c.project.id, { type: 'changed', by: c.user.id });
    return { ok: true, moved_back: back };
  });

  // ===================================================================
  // TICKETS
  // ===================================================================
  async function validateTicketFields(project: ProjectRow, b: Body, partial: boolean): Promise<TicketChanges> {
    const out: TicketChanges = {};
    if (!partial || b.title !== undefined) {
      const t = String(b.title ?? '').trim();
      if (!t) fail(400, 'Le titre est obligatoire.');
      if (t.length > 160) fail(400, 'Le titre ne doit pas dépasser 160 caractères.');
      out.title = t;
    }
    const ref = async (key: 'domain_id' | 'type_id' | 'column_id', table: string) => {
      if (b[key] === undefined) return;
      if (b[key] === null || b[key] === '') { out[key] = null; return; }
      if (!await one(`SELECT 1 FROM ${table} WHERE id = ? AND project_id = ?`, Number(b[key]), project.id)) fail(400, 'Valeur inconnue pour ce projet.');
      out[key] = Number(b[key]);
    };
    await ref('domain_id', 'domains'); await ref('type_id', 'ticket_types'); await ref('column_id', 'columns');
    if (b.size !== undefined) { if (b.size && !['S', 'M', 'L'].includes(b.size)) fail(400, 'Taille : S, M ou L.'); out.size = b.size || null; }
    // Cap : null ou vide = backlog. Un cap clôturé ne reçoit plus de tickets.
    if (b.cap_id !== undefined) {
      if (b.cap_id === null || b.cap_id === '') out.cap_id = null;
      else {
        const cap = await one<CapRow>('SELECT * FROM caps WHERE id = ? AND project_id = ?', Number(b.cap_id), project.id);
        if (!cap) fail(400, 'Cap inconnu pour ce projet.');
        if (cap.closed_at) fail(409, 'Ce cap est clôturé : choisissez un cap en cours ou à venir.');
        out.cap_id = cap.id;
      }
    }
    if (b.assignee_id !== undefined) out.assignee_id = await checkMemberOfProject(project, b.assignee_id);
    if (b.description !== undefined) {
      const d = String(b.description);
      if (d.length > MAX_DESCRIPTION) fail(400, 'Description trop longue.');
      // Un éditeur vide renvoie souvent « <p></p> » ou « <p><br></p> » : on enregistre alors une description vide.
      out.description = d.replace(/<p>(\s|<br\s*\/?>|&nbsp;)*<\/p>/gi, '').trim() === '' ? '' : d;
    }
    return out;
  }
  async function notifyAssignment(ticket: { id: number; title: string }, assigneeId: number | null | undefined, by: UserRow, project: ProjectRow): Promise<void> {
    if (!assigneeId || assigneeId === by.id) return;
    const u = await one<UserRow>('SELECT * FROM users WHERE id = ?', assigneeId);
    if (u && u.notif_assign) await sendMail(u.email, `Ticket assigné : ${ticket.title}`, `${by.name} vous a assigné « ${ticket.title} » dans le projet « ${project.name} ».\n${baseUrl}/projets/${project.id}?ticket=${ticket.id}`);
  }
  async function wipWarnings(project: ProjectRow, assigneeId: number | null, columnId: number): Promise<string[]> {
    const warnings: string[] = [];
    const col = await one<ColumnRow>('SELECT * FROM columns WHERE id = ?', columnId);
    if (col && col.wip_limit) {
      const n = (await count('SELECT COUNT(*) n FROM tickets WHERE column_id = ? AND deleted_at IS NULL', columnId));
      if (n > col.wip_limit) warnings.push(`La colonne « ${col.name} » dépasse sa limite (${n}/${col.wip_limit}).`);
    }
    if (col && col.is_wip && assigneeId) {
      const n = (await count('SELECT COUNT(*) n FROM tickets t JOIN columns c ON c.id = t.column_id WHERE t.project_id = ? AND t.assignee_id = ? AND c.is_wip = 1 AND t.deleted_at IS NULL', project.id, assigneeId));
      if (n > project.wip_per_person) {
        const who = await userName(assigneeId);
        warnings.push(`${who} a ${n} tickets en cours (limite ${project.wip_per_person}) : mieux vaut en finir un avant d'en commencer un autre.`);
      }
    }
    return warnings;
  }

  router.add('POST', '/api/projects/:id/tickets', async (ctx) => {
    const c = await requireProject(ctx, ctx.params.id, { write: true });
    const p = c.project;
    const b = ctx.body;
    // Saisie rapide : une liste de titres, un ticket par ligne.
    const titles = Array.isArray(b.titles) ? b.titles.map((t) => String(t).trim()).filter(Boolean) : [b.title];
    if (titles.length > 200) fail(400, '200 tickets maximum par saisie.');
    const base = await validateTicketFields(p, { ...b, title: titles[0] }, false);
    for (const t of titles) await validateTicketFields(p, { title: t }, true);
    // Sans précision, le ticket entre dans le cap en cours (ou le backlog s'il n'y en a pas).
    const capId = base.cap_id !== undefined ? base.cap_id : (D.activeCap(await projectCaps(p))?.id ?? null);
    const columnId = (capId !== null && base.column_id) || await firstColumnId(p.id);
    const col = (await one<ColumnRow>('SELECT * FROM columns WHERE id = ?', columnId)) ?? fail(404, 'Colonne introuvable.');
    const ids = await tx(async () => {
      const created = [];
      for (const title of titles) {
      const pos = (await one<{ p: number }>('SELECT COALESCE(MAX(position), 0) + 1 p FROM tickets WHERE column_id = ?', columnId))?.p ?? 1;
      const r = await run('INSERT INTO tickets (org_id, project_id, column_id, cap_id, title, domain_id, type_id, size, assignee_id, author_id, description, position, done_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
        p.org_id, p.id, columnId, capId, title, base.domain_id ?? null, base.type_id ?? null, base.size ?? null, base.assignee_id ?? null, c.user.id, base.description ?? '', pos, col.is_done ? new Date(now()).toISOString() : null);
      const id = Number(r.lastInsertRowid);
      await run('INSERT INTO history (org_id, ticket_id, user_id, field, old_value, new_value) VALUES (?,?,?,?,?,?)', p.org_id, id, c.user.id, 'création', null, title);
      created.push(id);
      }
      return created;
    });
    if (base.assignee_id) await notifyAssignment({ id: ids[0], title: titles[0] }, base.assignee_id, c.user, p);
    broadcast(p.id, { type: 'changed', by: c.user.id });
    return { ids, warnings: base.assignee_id ? await wipWarnings(p, base.assignee_id, columnId) : [] };
  });

  const FIELD_LABELS: Record<Exclude<keyof TicketChanges, 'cap_id'>, string> = { title: 'titre', domain_id: 'domaine', type_id: 'type', size: 'taille', assignee_id: 'responsable', description: 'description', column_id: 'colonne' };
  async function displayValue(field: string, v: unknown): Promise<string | null> {
    if (v === null || v === undefined || v === '') return null;
    const lookup = { domain_id: 'domains', type_id: 'ticket_types', column_id: 'columns', assignee_id: 'users' }[field];
    if (lookup) return (await one<{ name: string }>(`SELECT name FROM ${lookup} WHERE id = ?`, Number(v)))?.name ?? String(v);
    return String(v);
  }

  router.add('PATCH', '/api/tickets/:id', async (ctx) => {
    const c = await requireChild<TicketRow>(ctx, 'tickets', ctx.params.id, { write: true });
    const t = c.row; const p = c.project;
    if (t.deleted_at) fail(404, 'Ticket supprimé.');
    const { cap_id: newCap, ...changes } = await validateTicketFields(p, ctx.body, true);
    const capChanged = newCap !== undefined && newCap !== t.cap_id;
    if (capChanged && t.cap_id !== null && (await one<CapRow>('SELECT closed_at FROM caps WHERE id = ?', t.cap_id))?.closed_at) {
      fail(409, 'Ce ticket fait partie du bilan d\'un cap clôturé : il ne change plus de cap.');
    }
    const targetCap = capChanged ? newCap : t.cap_id;
    // Dans le backlog, un ticket est toujours dans la première colonne.
    if (capChanged && newCap === null) delete changes.column_id;
    await tx(async () => {
      if (capChanged) { await moveToCap(t, newCap, c.user.id); if (newCap === null) t.column_id = await firstColumnId(p.id); }
      const targetCol = changes.column_id ?? t.column_id;
      for (const field of Object.keys(changes) as (keyof typeof changes)[]) {
        const value = changes[field];
        if (value === t[field]) continue;
        // La description (HTML, parfois longue) n'est pas recopiée dans l'historique : on note seulement qu'elle a changé.
        const shown = field === 'description' ? [null, null] : [await displayValue(field, t[field]), await displayValue(field, value)];
        await run('INSERT INTO history (org_id, ticket_id, user_id, field, old_value, new_value) VALUES (?,?,?,?,?,?)', p.org_id, t.id, c.user.id, FIELD_LABELS[field], shown[0], shown[1]);
        await run(`UPDATE tickets SET ${field} = ? WHERE id = ?`, value, t.id);
      }
      // Date de passage en « Fait » : posée à l'entrée, effacée si le ticket revient en arrière.
      if (changes.column_id !== undefined && changes.column_id !== t.column_id) {
        const isDone = (await one<{ is_done: number }>('SELECT is_done FROM columns WHERE id = ?', targetCol))?.is_done;
        await run('UPDATE tickets SET done_at = ? WHERE id = ?', isDone ? new Date(now()).toISOString() : null, t.id);
      }
      // Position : index dans la colonne cible, puis renumérotation.
      // L'ordre se compte parmi les tickets du même cap (ou du backlog) dans la même colonne.
      if (ctx.body.index !== undefined || changes.column_id !== undefined || capChanged) {
        const others = (await all('SELECT id FROM tickets WHERE column_id = ? AND cap_id IS NOT DISTINCT FROM ? AND id != ? AND deleted_at IS NULL ORDER BY position', targetCol, targetCap, t.id)).map((r) => r.id);
        const idx = Math.max(0, Math.min(others.length, ctx.body.index === undefined ? others.length : Number(ctx.body.index)));
        others.splice(idx, 0, t.id);
        for (const [i, id] of others.entries()) await run('UPDATE tickets SET position = ? WHERE id = ?', i + 1, id);
      }
    });
    // Images collées puis retirées de la description : on les supprime pour ne pas garder de fichiers orphelins.
    if (changes.description !== undefined) {
      const inline = await all<{ id: number }>('SELECT id FROM attachments WHERE ticket_id = ? AND inline = 1', t.id);
      for (const a of inline) if (!changes.description.includes(`/api/attachments/${a.id}`)) await removeAttachment(a.id);
    }
    if (changes.assignee_id !== undefined && changes.assignee_id !== t.assignee_id) await notifyAssignment(t, changes.assignee_id, c.user, p);
    broadcast(p.id, { type: 'changed', by: c.user.id, ticket: t.id });
    const fresh = (await one<TicketRow>('SELECT * FROM tickets WHERE id = ?', t.id)) ?? fail(404, 'Ticket introuvable.');
    return { ticket: fresh, warnings: await wipWarnings(p, fresh.assignee_id, fresh.column_id) };
  });

  // Suppression : admin = tous ; collaborateur = seulement ceux dont il est l'auteur (RG-04 inclus).
  function canDelete(c: OrgCtx, authorId: number): boolean { return c.isAdmin || authorId === c.user.id; }
  router.add('DELETE', '/api/tickets/:id', async (ctx) => {
    const c = await requireChild<TicketRow>(ctx, 'tickets', ctx.params.id, { write: true });
    if (c.row.deleted_at) fail(404, 'Ticket déjà supprimé.');
    if (!canDelete(c, c.row.author_id)) fail(403, 'Vous ne pouvez supprimer que les tickets que vous avez créés.');
    await run('UPDATE tickets SET deleted_at = ? WHERE id = ?', now(), c.row.id);
    await run('INSERT INTO history (org_id, ticket_id, user_id, field, old_value, new_value) VALUES (?,?,?,?,?,?)', c.project.org_id, c.row.id, c.user.id, 'suppression', c.row.title, null);
    broadcast(c.project.id, { type: 'changed', by: c.user.id });
    return { ok: true };
  });
  router.add('POST', '/api/tickets/:id/restore', async (ctx) => {
    const c = await requireChild<TicketRow>(ctx, 'tickets', ctx.params.id, { write: true });
    if (!c.row.deleted_at || now() - c.row.deleted_at > UNDO_GRACE_MS) fail(409, "Trop tard pour annuler la suppression.");
    if (!canDelete(c, c.row.author_id)) fail(403, 'Action non autorisée.');
    await run('UPDATE tickets SET deleted_at = NULL WHERE id = ?', c.row.id);
    await run('INSERT INTO history (org_id, ticket_id, user_id, field, old_value, new_value) VALUES (?,?,?,?,?,?)', c.project.org_id, c.row.id, c.user.id, 'restauration', null, c.row.title);
    broadcast(c.project.id, { type: 'changed', by: c.user.id });
    return { ok: true };
  });

  router.add('GET', '/api/tickets/:id/history', async (ctx) => {
    const c = await requireChild<TicketRow>(ctx, 'tickets', ctx.params.id);
    const author = await one('SELECT name FROM users WHERE id = ?', c.row.author_id);
    return {
      author: author ? author.name : 'Utilisateur supprimé',
      entries: await all('SELECT h.*, u.name AS user_name FROM history h LEFT JOIN users u ON u.id = h.user_id WHERE h.ticket_id = ? AND h.org_id = ? ORDER BY h.id DESC', c.row.id, c.project.org_id),
    };
  });

  // ===================================================================
  // PIÈCES JOINTES (contenu via server/storage.ts : base de données aujourd'hui, S3 plus tard)
  // ===================================================================
  async function removeAttachment(id: number): Promise<void> {
    await files.remove(id);
    await run('DELETE FROM attachments WHERE id = ?', id);
  }
  const attachmentInfo = (a: AttachmentRow & { author_name?: string | null }) => ({
    id: a.id, ticket_id: a.ticket_id, name: a.name, mime: a.mime, size: a.size, is_image: !!a.is_image, inline: !!a.inline,
    author_id: a.author_id, author_name: a.author_name ?? null, created_at: a.created_at, url: `/api/attachments/${a.id}`,
  });

  router.add('GET', '/api/tickets/:id/attachments', async (ctx) => {
    const c = await requireChild<TicketRow>(ctx, 'tickets', ctx.params.id);
    const rows = await all<AttachmentRow & { author_name: string | null }>('SELECT a.*, u.name AS author_name FROM attachments a LEFT JOIN users u ON u.id = a.author_id WHERE a.ticket_id = ? AND a.org_id = ? AND a.inline = 0 ORDER BY a.id', c.row.id, c.project.org_id);
    return { attachments: rows.map(attachmentInfo), max_bytes: await maxUpload() };
  });

  // Envoi : corps brut (le fichier), nom dans l'en-tête X-Filename (encodé), ?inline=1 pour une image collée dans la description.
  router.add('POST', '/api/tickets/:id/attachments', async (ctx) => {
    const c = await requireChild<TicketRow>(ctx, 'tickets', ctx.params.id, { write: true });
    if (c.row.deleted_at) fail(404, 'Ticket supprimé.');
    const data = ctx.raw ?? Buffer.alloc(0);
    if (!data.length) fail(400, 'Fichier vide.');
    let name = 'fichier';
    try { name = decodeURIComponent(String(ctx.req.headers['x-filename'] || 'fichier')); } catch { /* nom illisible : valeur par défaut */ }
    name = name.replace(/[\u0000-\u001f\\/]/g, '_').trim().slice(0, 180) || 'fichier';
    const image = sniffImage(data);
    const inline = ctx.query.get('inline') === '1';
    if (inline && !image) fail(400, 'Seules les images PNG, JPEG, GIF ou WebP peuvent être collées dans la description.');
    const declared = String(ctx.req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const mime = image ?? (/^[a-z]+\/[a-z0-9.+-]+$/.test(declared) ? declared : 'application/octet-stream');
    const id = await tx(async () => {
      const r = await run('INSERT INTO attachments (org_id, project_id, ticket_id, name, mime, size, is_image, inline, author_id) VALUES (?,?,?,?,?,?,?,?,?)',
        c.project.org_id, c.project.id, c.row.id, name, mime, data.length, image ? 1 : 0, inline ? 1 : 0, c.user.id);
      const newId = Number(r.lastInsertRowid);
      await files.put(newId, data);
      if (!inline) await run('INSERT INTO history (org_id, ticket_id, user_id, field, old_value, new_value) VALUES (?,?,?,?,?,?)', c.project.org_id, c.row.id, c.user.id, 'pièce jointe', null, name);
      return newId;
    });
    if (!inline) broadcast(c.project.id, { type: 'changed', by: c.user.id, ticket: c.row.id });
    const a = (await one<AttachmentRow>('SELECT * FROM attachments WHERE id = ?', id)) ?? fail(500, 'Pièce jointe introuvable.');
    return { attachment: attachmentInfo({ ...a, author_name: c.user.name }) };
  });

  // Téléchargement : les images vérifiées s'affichent dans la page, tout le reste est proposé en téléchargement.
  router.add('GET', '/api/attachments/:id', async (ctx) => {
    const c = await requireChild<AttachmentRow>(ctx, 'attachments', ctx.params.id);
    const a = c.row;
    const data = (await files.get(a.id)) ?? fail(404, 'Fichier introuvable.');
    const ascii = a.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
    const disposition = a.is_image && ctx.query.get('download') !== '1' ? 'inline' : 'attachment';
    ctx.res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': a.is_image ? a.mime : 'application/octet-stream',
      'Content-Length': String(data.length),
      'Content-Disposition': `${disposition}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(a.name)}`,
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, max-age=86400',
    });
    ctx.res.end(data);
    return undefined;
  });

  router.add('DELETE', '/api/attachments/:id', async (ctx) => {
    const c = await requireChild<AttachmentRow>(ctx, 'attachments', ctx.params.id, { write: true });
    const a = c.row;
    if (!c.isAdmin && a.author_id !== c.user.id) fail(403, 'Vous ne pouvez retirer que les pièces jointes que vous avez ajoutées.');
    await tx(async () => {
      await removeAttachment(a.id);
      if (!a.inline) await run('INSERT INTO history (org_id, ticket_id, user_id, field, old_value, new_value) VALUES (?,?,?,?,?,?)', c.project.org_id, a.ticket_id, c.user.id, 'pièce jointe', a.name, null);
    });
    broadcast(c.project.id, { type: 'changed', by: c.user.id, ticket: a.ticket_id });
    return { ok: true };
  });

  // ===================================================================
  // DÉCISIONS
  // ===================================================================
  router.add('GET', '/api/projects/:id/decisions', async (ctx) => {
    const c = await requireProject(ctx, ctx.params.id);
    const search = `%${(ctx.query.get('q') || '').trim()}%`;
    const rows = await all(`SELECT d.*, u.name AS decider_name, a.name AS author_name FROM decisions d LEFT JOIN users u ON u.id = d.decider_id LEFT JOIN users a ON a.id = d.author_id
      WHERE d.project_id = ? AND d.org_id = ? AND d.deleted_at IS NULL AND (d.text ILIKE ? OR d.reason ILIKE ?) ORDER BY d.decided_at DESC, d.id DESC`, c.project.id, c.project.org_id, search, search);
    return { decisions: rows.map((d) => ({ ...d, can_delete: canDelete(c, d.author_id) })) };
  });
  router.add('POST', '/api/projects/:id/decisions', async (ctx) => {
    const c = await requireProject(ctx, ctx.params.id, { write: true });
    const text = String(ctx.body.text || '').trim();
    if (!text) fail(400, 'Décrivez la décision.');
    const date = ctx.body.decided_at || D.todayIso(new Date(now()));
    if (!validDate(date)) fail(400, 'Date invalide.');
    await run('INSERT INTO decisions (org_id, project_id, text, reason, decider_id, author_id, decided_at) VALUES (?,?,?,?,?,?,?)',
      c.project.org_id, c.project.id, text.slice(0, 1000), String(ctx.body.reason || '').slice(0, 20000), await checkMemberOfProject(c.project, ctx.body.decider_id), c.user.id, date);
    broadcast(c.project.id, { type: 'changed', by: c.user.id, what: 'decisions' });
    return { ok: true };
  });
  router.add('DELETE', '/api/decisions/:id', async (ctx) => {
    const c = await requireChild<DecisionRow>(ctx, 'decisions', ctx.params.id, { write: true });
    if (!canDelete(c, c.row.author_id)) fail(403, 'Vous ne pouvez supprimer que les décisions que vous avez notées.');
    await run('UPDATE decisions SET deleted_at = ? WHERE id = ?', now(), c.row.id);
    broadcast(c.project.id, { type: 'changed', by: c.user.id, what: 'decisions' });
    return { ok: true };
  });

  // ===================================================================
  // COMMENTAIRES SUR UN TICKET
  // Tout membre (hors lecture seule) commente ; l'auteur modifie les siens ; l'auteur ou un admin supprime.
  // ===================================================================
  const MAX_COMMENT = 5000;
  const commentBody = (b: unknown): string => {
    const text = String(b ?? '').replace(/\r\n/g, '\n').trim();
    if (!text) fail(400, 'Le commentaire est vide.');
    if (text.length > MAX_COMMENT) fail(400, `Le commentaire ne doit pas dépasser ${MAX_COMMENT} caractères.`);
    return text;
  };
  // Historique du ticket : l'ajout et la suppression d'un commentaire y sont notés, avec un extrait du texte.
  const excerpt = (body: string) => { const one = body.replace(/\s+/g, ' ').trim(); return one.length > 80 ? `${one.slice(0, 79)}…` : one; };
  const noteComment = (orgId: number, ticketId: number, userId: number, field: 'commentaire' | 'commentaire supprimé', body: string) =>
    run('INSERT INTO history (org_id, ticket_id, user_id, field, old_value, new_value) VALUES (?,?,?,?,?,?)',
      orgId, ticketId, userId, field, field === 'commentaire supprimé' ? excerpt(body) : null, field === 'commentaire' ? excerpt(body) : null);
  router.add('GET', '/api/tickets/:id/comments', async (ctx) => {
    const c = await requireChild<TicketRow>(ctx, 'tickets', ctx.params.id);
    const rows = await all<CommentRow & { author_name: string | null }>(
      'SELECT cm.*, u.name AS author_name FROM comments cm LEFT JOIN users u ON u.id = cm.author_id WHERE cm.ticket_id = ? AND cm.org_id = ? ORDER BY cm.created_at, cm.id',
      c.row.id, c.project.org_id);
    return { comments: rows.map((r) => ({ ...r, can_edit: r.author_id === c.user.id, can_delete: r.author_id === c.user.id || c.isAdmin })) };
  });
  router.add('POST', '/api/tickets/:id/comments', async (ctx) => {
    const c = await requireChild<TicketRow>(ctx, 'tickets', ctx.params.id, { write: true });
    if (c.row.deleted_at) fail(404, 'Ticket supprimé.');
    const body = commentBody(ctx.body.body);
    const r = await tx(async () => {
      const ins = await run('INSERT INTO comments (org_id, project_id, ticket_id, author_id, body) VALUES (?,?,?,?,?)',
        c.project.org_id, c.project.id, c.row.id, c.user.id, body);
      await noteComment(c.project.org_id, c.row.id, c.user.id, 'commentaire', body);
      return ins;
    });
    broadcast(c.project.id, { type: 'changed', by: c.user.id, ticket: c.row.id });
    return { id: r.lastInsertRowid };
  });
  router.add('PATCH', '/api/comments/:id', async (ctx) => {
    const c = await requireChild<CommentRow>(ctx, 'comments', ctx.params.id, { write: true });
    if (c.row.author_id !== c.user.id) fail(403, 'Vous ne pouvez modifier que vos propres commentaires.');
    await run('UPDATE comments SET body = ?, updated_at = now() WHERE id = ?', commentBody(ctx.body.body), c.row.id);
    broadcast(c.project.id, { type: 'changed', by: c.user.id, ticket: c.row.ticket_id });
    return { ok: true };
  });
  router.add('DELETE', '/api/comments/:id', async (ctx) => {
    const c = await requireChild<CommentRow>(ctx, 'comments', ctx.params.id, { write: true });
    if (c.row.author_id !== c.user.id && !c.isAdmin) fail(403, 'Vous ne pouvez supprimer que vos propres commentaires.');
    await tx(async () => {
      await run('DELETE FROM comments WHERE id = ?', c.row.id);
      await noteComment(c.project.org_id, c.row.ticket_id, c.user.id, 'commentaire supprimé', c.row.body);
    });
    broadcast(c.project.id, { type: 'changed', by: c.user.id, ticket: c.row.ticket_id });
    return { ok: true };
  });

  // ===================================================================
  // TEMPS RÉEL (Server-Sent Events) + présence
  // ===================================================================
  router.add('GET', '/api/projects/:id/events', async (ctx) => {
    const c = await requireProject(ctx, ctx.params.id);
    const pid = c.project.id;
    ctx.res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    ctx.res.write('retry: 2000\n\n');
    const client = { res: ctx.res, userId: c.user.id };
    const set = streams.get(pid) ?? new Set<SseClient>();
    streams.set(pid, set);
    set.add(client);
    presence(pid);
    const ping = setInterval(() => ctx.res.write(': ping\n\n'), 25000);
    ctx.req.on('close', () => { clearInterval(ping); streams.get(pid)?.delete(client); presence(pid); });
    return undefined;
  });

  // ===================================================================
  // CONNECTEUR MCP (Claude, ChatGPT) : autorisation dans server/oauth.ts, outils dans server/mcp.ts
  // ===================================================================
  const oauth = setupOAuth({ router, db, now, baseUrl, requireUser });
  // Contexte d'une route appelée par le connecteur. Seules des routes JSON sont appelées : elles n'utilisent ni req ni res.
  const internalCtx = (user: UserRow, params: Record<string, string> = {}, body: Body = {}): Ctx =>
    ({ req: undefined as never, res: undefined as never, params, query: new URLSearchParams(), user, body });
  const mcp = createMcp({
    signaler,
    baseUrl: oauth.issuer,
    async api(user, method, path, body) {
      const m = router.match(method, path) ?? fail(404, 'Route inconnue.');
      const resultat = await m.handler(internalCtx(user, m.params, body));
      await supervision.action(method, m.pattern, resultat, user);
      return resultat;
    },
    async projects(user) {
      const rows = await all<ProjectRow & { org_name: string }>(`SELECT p.*, o.name AS org_name FROM projects p JOIN members m ON m.org_id = p.org_id AND m.user_id = ? JOIN orgs o ON o.id = p.org_id
        WHERE p.deleted_at IS NULL ORDER BY o.name, p.archived, p.target_date`, user.id);
      return Promise.all(rows.map(async (p) => ({ ...await projectSummary(p), organisation: p.org_name })));
    },
    async ticketProject(user, ticketId) {
      const c = await requireChild<TicketRow>(internalCtx(user), 'tickets', ticketId);
      if (c.row.deleted_at) fail(404, 'Ticket supprimé.');
      return c.project.id;
    },
  });
  const MCP_ORIGINS = [oauth.issuer, 'https://claude.ai', 'https://claude.com', 'https://chatgpt.com'];
  router.add('POST', '/mcp', async (ctx) => {
    const origin = ctx.req.headers.origin;
    if (origin && !MCP_ORIGINS.includes(origin)) fail(403, 'Origine refusée.');
    const user = await oauth.bearerUser(ctx.req.headers.authorization);
    if (!user) { sendJson(ctx.res, 401, { error: 'invalid_token', error_description: 'Connexion à CapJ requise.' }, { 'WWW-Authenticate': oauth.challenge }); return undefined; }
    void supervision.activite(user);
    const version = ctx.req.headers['mcp-protocol-version'];
    const r = await mcp(user, ctx.body, Array.isArray(version) ? version[0] : version);
    if (r.body === null) { ctx.res.writeHead(r.status, SECURITY_HEADERS); ctx.res.end(); } else sendJson(ctx.res, r.status, r.body);
    return undefined;
  });
  // Pas de flux serveur → client ni de session : seul POST est accepté.
  const mcpPostOnly = async (ctx: Ctx) => { sendJson(ctx.res, 405, { error: 'Méthode non autorisée.' }, { Allow: 'POST' }); return undefined; };
  router.add('GET', '/mcp', mcpPostOnly);
  router.add('DELETE', '/mcp', mcpPostOnly);

  // Signaux de l'interface : écran consulté (compteur anonyme) et erreur du navigateur.
  router.add('POST', '/api/mesure', async (ctx) => { await supervision.ecran(ctx.body, ctx.user, ctx.req.headers['user-agent'] ?? ''); return { ok: true }; });
  router.add('POST', '/api/mesure/erreur', async (ctx) => { await supervision.erreurNavigateur(ctx.body); return { ok: true }; });
  // Console propriétaire (supervision et réglages) : 404 pour les autres comptes (on ne révèle pas son existence).
  const requireProprietaire = (ctx: Ctx): UserRow => { const u = requireUser(ctx); if (!supervision.autorise(u)) fail(404, 'Route inconnue.'); return u; };
  const vueReglages = async () => ({
    reglages: await reglages.lire(), modification: await reglages.derniereModification() ?? null,
    proprietaires: supervision.proprietaires, mesure_possible: mesureEcrans, max_upload_limite: MAX_UPLOAD_MO, offres: grilleOffres(),
    // Présence des clés seulement : leur valeur ne sort jamais du serveur.
    etat: etatConfiguration({
      baseUrl, paiement, cleStripe: process.env.STRIPE_SECRET_KEY ?? '', secretWebhook: stripeWebhookSecret,
      expediteur: mailer?.from ?? null, raisonSansMail: mailer ? null : mailerDisabledReason(),
    }),
  });
  router.add('GET', '/api/console/vue', async (ctx) => {
    requireProprietaire(ctx);
    const jours = Number(ctx.query.get('jours'));
    return vueEnsemble({ db, now: now(), equipe: supervision.proprietaires }, [7, 30, 90].includes(jours) ? jours : 30);
  });
  router.add('GET', '/api/console/organisations', async (ctx) => { requireProprietaire(ctx); return listeOrganisations(db); });
  router.add('GET', '/api/console/comptes', async (ctx) => { requireProprietaire(ctx); return listeComptes(db); });
  router.add('GET', '/api/console/reglages', async (ctx) => { requireProprietaire(ctx); return vueReglages(); });
  router.add('PATCH', '/api/console/reglages', async (ctx) => {
    const u = requireProprietaire(ctx);
    await reglages.modifier(ctx.body, u.id);
    return vueReglages();
  });
  router.add('GET', '/api/supervision', async (ctx) => {
    requireProprietaire(ctx);
    const jours = Number(ctx.query.get('jours'));
    return supervision.bilan([7, 30, 90].includes(jours) ? jours : 30);
  });
  router.add('POST', '/api/supervision/erreurs/:id/regler', async (ctx) => {
    requireProprietaire(ctx);
    if (!(await supervision.regler(Number(ctx.params.id)))) fail(404, 'Erreur introuvable.');
    return { ok: true };
  });
  router.add('POST', '/api/supervision/alerte-test', async (ctx) => {
    requireProprietaire(ctx);
    const emails = await supervision.destinataires();
    const texte = `Cet e-mail confirme que les alertes de CapJ arrivent bien.\n\nConsole propriétaire : ${baseUrl}/console/supervision`;
    if (!mailer) { for (const a of emails) await sendMail(a, 'CapJ : alerte de test', texte); return { ok: true, emails }; }
    try { for (const a of emails) await mailer.send({ to: a, subject: 'CapJ : alerte de test', text: texte }); } catch (e) { fail(502, `Envoi impossible : ${explainSmtpError(e, mailer.port)}`); }
    return { ok: true, emails };
  });

  // Contrôle de santé (Docker, déploiement, surveillance) : le serveur répond et la base aussi.
  router.add('GET', '/api/health', async () => { await one('SELECT 1 AS ok'); return { ok: true }; });

  // ===================================================================
  // NOTIFICATIONS : résumé quotidien (à lancer chaque matin par une tâche planifiée)
  // ===================================================================
  async function dailyDigest(): Promise<number> {
    const users = await all<UserRow>('SELECT * FROM users WHERE notif_daily = 1');
    let sent = 0;
    for (const u of users) {
      const rows = await all(`SELECT t.title, p.name AS project, c.name AS col FROM tickets t JOIN projects p ON p.id = t.project_id JOIN columns c ON c.id = t.column_id JOIN members m ON m.org_id = t.org_id AND m.user_id = ?
        WHERE t.assignee_id = ? AND t.deleted_at IS NULL AND p.deleted_at IS NULL AND p.archived = 0 AND c.is_done = 0 AND c.in_scope = 1 AND t.cap_id IS NOT NULL ORDER BY p.name`, u.id, u.id);
      if (!rows.length) continue;
      await sendMail(u.email, 'Votre résumé du jour', `Bonjour ${u.name},\n\nVos tickets ouverts :\n${rows.map((r) => `- [${r.project}] ${r.title} (${r.col})`).join('\n')}\n\nBonne journée !`);
      sent++;
    }
    return sent;
  }

  // ===================================================================
  // ABONNEMENTS : échéances et rappel avant renouvellement annuel (tâche quotidienne)
  // ===================================================================
  const frDate = (ms: number) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(ms));
  async function billingJobs(): Promise<{ notices: number; renewed: number; ended: number; warned: number; purged: number }> {
    const out = { notices: 0, renewed: 0, ended: 0, warned: 0, purged: 0 };
    // 1. Échéances passées : fin de l'abonnement si résilié, sinon renouvellement (paiement simulé : à brancher sur Stripe).
    //    Les abonnements Stripe sont renouvelés (ou arrêtés) par Stripe, qui prévient CapJ par webhook.
    for (const o of await all<OrgRow>("SELECT * FROM orgs WHERE sub_status = 'active' AND stripe_subscription_id IS NULL AND period_end IS NOT NULL AND period_end <= ?", now())) {
      if (o.cancel_at_period_end) { // abonnement résilié arrivé à échéance : retour à l'offre gratuite
        await run("UPDATE orgs SET plan = 'demarrage', sub_status = 'free', cancel_at_period_end = 0, period_end = NULL, renewal_notice_for = NULL WHERE id = ?", o.id);
        out.ended++;
        continue;
      }
      await tx(async () => {
        await run('UPDATE orgs SET period_end = ?, renewal_notice_for = NULL WHERE id = ?', D.addPeriod(o.period_end!, o.billing_cycle), o.id);
        const n = (await count('SELECT COUNT(*) n FROM invoices')) + 1;
        await run('INSERT INTO invoices (org_id, number, plan, cycle, amount_ht) VALUES (?,?,?,?,?)', o.id, `F${new Date(now()).getFullYear()}-${String(n).padStart(5, '0')}`, o.plan, o.billing_cycle, D.planPrice(o.plan, o.billing_cycle));
      });
      out.renewed++;
    }
    // 2. Rappel avant le renouvellement d'un abonnement annuel, une seule fois par échéance, à tous les admins.
    const soon = now() + D.RENEWAL_NOTICE_DAYS * DAY;
    const due = await all<OrgRow>(`SELECT * FROM orgs WHERE sub_status = 'active' AND billing_cycle = 'annuel' AND cancel_at_period_end = 0
      AND period_end IS NOT NULL AND period_end <= ? AND renewal_notice_for IS DISTINCT FROM period_end`, soon);
    for (const o of due) {
      const end = o.period_end!;
      const amount = D.planPrice(o.plan, 'annuel');
      const admins = await all<{ email: string; name: string }>("SELECT u.email, u.name FROM users u JOIN members m ON m.user_id = u.id WHERE m.org_id = ? AND m.role = 'admin'", o.id);
      for (const a of admins) {
        await sendMail(a.email, `CapJ : votre abonnement annuel sera renouvelé le ${frDate(end)}`,
          `Bonjour ${a.name},\n\nL'abonnement annuel CapJ de « ${o.name} » (offre ${D.PLANS[o.plan].label}, ${amount} € HT par an) `
          + `sera renouvelé automatiquement le ${frDate(end)}.\n\n`
          + `============================================================\n`
          + `  VOUS POUVEZ VOUS OPPOSER À CE RENOUVELLEMENT\n`
          + `  jusqu'au ${frDate(end - DAY)} inclus, sans frais.\n`
          + `============================================================\n\n`
          + `Pour ne pas renouveler, ou passer au paiement mensuel sans engagement : ${baseUrl}/abonnement\n\n`
          + `Si vous ne faites rien, l'abonnement continue pour un an et vous recevrez la facture correspondante.\n\nL'équipe CapJ`);
      }
      await run('UPDATE orgs SET renewal_notice_for = ? WHERE id = ?', end, o.id);
      out.notices++;
    }
    // 3. Organisations en lecture seule (essai terminé ou abonnement arrivé à échéance) : prévenues 7 jours avant,
    //    puis supprimées 90 jours après (CGU, article 6). Jamais pendant la gratuité de lancement (paiement « beta »).
    if (!beta) {
      for (const o of await all<OrgRow>("SELECT * FROM orgs WHERE (sub_status = 'trial' AND trial_ends_at < ?) OR sub_status = 'ended'", now())) {
        if (!isReadOnly(o)) continue;
        const purgeAt = readOnlySince(o) + D.READONLY_RETENTION_DAYS * DAY;
        const left = purgeAt - now();
        if (left <= 0) {
          await deleteOrgData(o.id);
          out.purged++;
        } else if (left <= 7 * DAY && left > 6 * DAY) {
          const admins = await all<{ email: string; name: string }>("SELECT u.email, u.name FROM users u JOIN members m ON m.user_id = u.id WHERE m.org_id = ? AND m.role = 'admin'", o.id);
          for (const a of admins) {
            await sendMail(a.email, `CapJ : les données de « ${o.name} » seront supprimées le ${frDate(purgeAt)}`,
              `Bonjour ${a.name},\n\nL'espace CapJ de « ${o.name} » est en lecture seule depuis le ${frDate(readOnlySince(o))}. `
              + `Comme prévu par nos conditions générales, ses données seront définitivement supprimées le ${frDate(purgeAt)}.\n\n`
              + `Pour les garder, choisissez une offre : ${baseUrl}/abonnement\n`
              + `Pour les récupérer avant la suppression, un admin peut les exporter depuis la page Équipe.\n\nL'équipe CapJ`);
          }
          out.warned++;
        }
      }
    }
    return out;
  }

  // ===================================================================
  // OUTILS DE DÉVELOPPEMENT (désactivés en production)
  // ===================================================================
  if (dev) {
    router.add('GET', '/api/dev/mails', async () => ({ mails: await all('SELECT * FROM mails ORDER BY id DESC LIMIT 50') }));
    router.add('POST', '/api/dev/expire-trial', async (ctx) => { const c = await requireOrg(ctx); await run('UPDATE orgs SET trial_ends_at = ? WHERE id = ?', now() - 1000, c.org.id); return { ok: true }; });
    router.add('POST', '/api/dev/daily-digest', async () => ({ sent: await dailyDigest() }));
    router.add('POST', '/api/dev/billing-jobs', async () => billingJobs());
    // Rapproche l'échéance de l'abonnement de l'organisation courante (tests du rappel et de la résiliation).
    router.add('POST', '/api/dev/period-end', async (ctx) => {
      const c = await requireOrg(ctx);
      await run('UPDATE orgs SET period_end = ? WHERE id = ?', now() + Number(ctx.body.days ?? 0) * DAY, c.org.id);
      return { ok: true };
    });
    // Diagnostic de l'envoi réel : connexion au serveur SMTP, puis envoi d'un e-mail de test, en attendant le résultat.
    router.add('POST', '/api/dev/smtp-test', async (ctx) => {
      const user = requireUser(ctx);
      const to = String(ctx.body.to || user.email).trim();
      if (!mailer) return { ok: false, step: 'configuration', error: mailerDisabledReason() ?? 'Envoi réel non configuré.' };
      try { await mailer.verify(); } catch (e) { return { ok: false, step: 'connexion', error: explainSmtpError(e, mailer.port) }; }
      try {
        await mailer.send({ to, subject: 'CapJ : e-mail de test', text: `Bonjour,\n\nCet e-mail confirme que CapJ peut envoyer des messages depuis ${mailer.from}.\n\nSi vous le trouvez dans les indésirables, il faudra configurer SPF et DKIM sur le domaine d'envoi.` });
      } catch (e) { return { ok: false, step: 'envoi', error: explainSmtpError(e, mailer.port) }; }
      return { ok: true, from: mailer.from, to };
    });
  }

  // ===================================================================
  // SERVEUR
  // ===================================================================
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    const pathname = url.pathname;
    if (!pathname.startsWith('/api/') && pathname !== '/mcp' && !pathname.startsWith('/.well-known/oauth-')) {
      if (!fs.existsSync(path.join(publicDir, 'index.html'))) {
        res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS });
        return res.end('<!doctype html><meta charset="utf-8"><title>CapJ</title><p style="font-family:system-ui;margin:40px">Interface non compilée : lancez <code>npm run build</code> (ou <code>npm run dev</code>), puis rechargez la page.</p>');
      }
      return serveStatic(publicDir, req, res, pathname);
    }
    let route = pathname; // modèle de la route (« /api/projects/:id »), sans identifiant ni jeton
    try {
      const m = router.match(req.method ?? 'GET', pathname);
      if (!m) fail(404, 'Route inconnue.');
      route = m.pattern;
      for (const k of ['id', 'userId']) if (k in m.params && !/^\d{1,9}$/.test(m.params[k])) fail(404, 'Élément introuvable.');
      // Protection CSRF : toute écriture doit venir de notre interface (en-tête personnalisé + JSON).
      const webhook = req.method === 'POST' && pathname === '/api/stripe/webhook'; // signé par Stripe, vérifié dans la route
      // Appels de Claude ou de ChatGPT (pas de cookie lu : jeton ou code vérifié dans la route).
      const connector = pathname === '/mcp' || pathname === '/api/oauth/token' || pathname === '/api/oauth/register';
      if (req.method !== 'GET' && !webhook && !connector && req.headers['x-requested-with'] !== 'capj') fail(403, 'Requête refusée.');
      const s = connector ? null : await getSessionUser(req);
      const form = pathname === '/api/oauth/token'; // formulaire, lu dans la route
      const upload = req.method === 'POST' && UPLOAD_ROUTE.test(pathname);
      if (upload && !s) fail(401, 'Connectez-vous.'); // ne pas lire un fichier envoyé sans session
      const ctx = {
        req, res, params: m.params, query: url.searchParams, user: s?.user || null, sid: s?.sid,
        body: req.method === 'GET' || upload || webhook || form ? {} : await readJson(req),
        raw: upload ? await readRaw(req, await maxUpload()) : webhook || form ? await readRaw(req, 1_000_000) : undefined,
      };
      const result = await m.handler(ctx);
      await supervision.action(req.method ?? 'GET', m.pattern, result, ctx.user);
      if (result !== undefined) sendJson(res, 200, result);
    } catch (e) {
      if (e instanceof HttpError) return sendJson(res, e.status, { error: e.message, ...(e.extra || {}) });
      console.error(e);
      void signaler(e, `${req.method} ${route}`);
      sendJson(res, 500, { error: 'Erreur interne. Réessayez dans un instant.' });
    }
  });

  const echecTache = (nom: string) => (e: unknown) => { console.error(`${nom} :`, e); void signaler(e, `tâche : ${nom}`); };
  const timer = setInterval(() => purgeTrash().catch(echecTache('Purge corbeille')), 6 * 3600 * 1000);
  timer.unref();
  // Résumé quotidien : une fois par jour, à partir de 7 h (heure de Paris). La table job_runs garantit
  // un seul envoi par jour, même si le serveur redémarre.
  const jobsOn = opts.jobs ?? !dev;
  const jobTimer = jobsOn ? setInterval(() => {
    const hour = Number(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: 'numeric', hour12: false }).format(new Date(now())));
    if (hour < 7) return;
    one<{ day: string }>("INSERT INTO job_runs (name, day) VALUES ('resume-quotidien', ?) ON CONFLICT DO NOTHING RETURNING day", D.todayIso(new Date(now())))
      .then((r) => (r ? dailyDigest().then((n) => console.log(`📨 Résumé quotidien : ${n} e-mail(s).`)) : undefined))
      .catch(echecTache('Résumé quotidien'));
    one<{ day: string }>("INSERT INTO job_runs (name, day) VALUES ('abonnements', ?) ON CONFLICT DO NOTHING RETURNING day", D.todayIso(new Date(now())))
      .then((r) => (r ? billingJobs().then((n) => console.log(`💳 Abonnements : ${n.notices} rappel(s), ${n.renewed} renouvellement(s), ${n.ended} fin(s), ${n.warned} avertissement(s), ${n.purged} suppression(s).`)) : undefined))
      .catch(echecTache('Abonnements'));
    one<{ day: string }>("INSERT INTO job_runs (name, day) VALUES ('supervision', ?) ON CONFLICT DO NOTHING RETURNING day", D.todayIso(new Date(now())))
      .then((r) => (r ? supervision.purger() : undefined))
      .catch(echecTache('Supervision'));
  }, 10 * 60 * 1000) : null;
  jobTimer?.unref();
  server.on('close', () => { clearInterval(timer); if (jobTimer) clearInterval(jobTimer); for (const set of streams.values()) for (const c of set) c.res.end(); db.close().catch(() => {}); });

  return { server, db, mailer, signaler, purgeTrash, dailyDigest, billingJobs };
}

// Lancement direct : « node server/app.ts » (Node exécute le TypeScript sans compilation).
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  const { server, db, mailer, signaler } = createApp({ secureCookies: process.env.NODE_ENV === 'production' });
  if (mailer) {
    mailer.verify()
      .then(() => console.log(`✉️  Envoi d'e-mails actif (expéditeur : ${mailer.from}).`))
      .catch((e: Error) => console.error(`❌ Connexion SMTP impossible : ${e.message}. Vérifiez SMTP_* dans .env.`));
  } else console.log("✉️  Envoi d'e-mails non configuré : les e-mails sont visibles dans le menu « E-mails (dév.) ».");
  db.migrate() // crée les tables manquantes (idempotent)
    .then(() => server.listen(port, () => console.log(`CapJ démarré sur http://localhost:${port}`)))
    .catch((e: Error) => { console.error('Connexion à PostgreSQL impossible :', e.message); process.exit(1); });
  // Erreur non prévue : signalée, puis arrêt comme Node le ferait seul (Docker relance le serveur).
  process.on('uncaughtException', (e) => {
    console.error(e);
    setTimeout(() => process.exit(1), 8000);
    void signaler(e, 'arrêt du serveur').finally(() => process.exit(1));
  });
  // Arrêt propre (docker stop, redéploiement) : on ferme les connexions, puis la base.
  const stop = (signal: string) => {
    console.log(`${signal} reçu : arrêt de CapJ…`);
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => server.closeAllConnections(), 3000).unref(); // flux temps réel encore ouverts
    setTimeout(() => process.exit(0), 8000).unref();
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
}
