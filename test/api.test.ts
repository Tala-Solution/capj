// Tests d'acceptation (section 12 du cahier des charges) : parcours P1 à P4, droits, isolation, temps réel.
// Lancement : npm test (utilise DATABASE_URL_TEST du fichier .env)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server/app.ts';
import * as D from '../server/domain.ts';
import { masquer, nettoyerPile } from '../server/supervision.ts';
import { signWebhook, StripeError, type StripeClient, type StripeObject } from '../server/stripe.ts';

// Réponses JSON lues librement dans les tests.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
interface Response { status: number; data: Json; headers: Headers }
interface Client { call(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<Response>; readonly cookie: string }

let app: ReturnType<typeof createApp>;
let base: string;
before(async () => {
  // Base de test dédiée, vidée à chaque lancement (jamais la base de travail).
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error('DATABASE_URL_TEST manquant dans .env');
  app = createApp({ databaseUrl: url, dev: true, quiet: true, mailer: null }); // jamais d'envoi réel en test
  await app.db.reset();
  await new Promise<void>((r) => app.server.listen(0, r));
  base = `http://localhost:${(app.server.address() as AddressInfo).port}`;
});
after(() => new Promise<void>((r) => app.server.close(() => r())));

// Client HTTP avec son propre cookie de session.
function client(): Client {
  let cookie = '';
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> => {
    const res = await fetch(base + path, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'capj', cookie, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const text = await res.text();
    let data: Json; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, headers: res.headers };
  };
  return { call, get cookie() { return cookie; } };
}
const lastMail = async (to: string): Promise<{ subject: string; body: string }> => (await client().call('GET', '/api/dev/mails')).data.mails.find((m: Json) => m.to_email === to);
const tokenIn = (body: string, key: string) => new URL(body.match(/https?:\/\/\S+/)![0]).searchParams.get(key);

async function signupVerified(name: string, email: string): Promise<Client> {
  const c = client();
  assert.equal((await c.call('POST', '/api/auth/signup', { name, email, password: 'motdepasse1' })).status, 200);
  const t = tokenIn((await lastMail(email)).body, 'token');
  assert.equal((await c.call('GET', `/api/auth/verify?token=${t}`)).status, 302);
  return c;
}
async function invite(admin: Client, email: string, role: string, name: string): Promise<Client> {
  assert.equal((await admin.call('POST', '/api/org/invitations', { email, role })).status, 200);
  const t = tokenIn((await lastMail(email)).body, 'token');
  const c = client();
  await c.call('POST', '/api/auth/signup', { name, email, password: 'motdepasse1' });
  const r = await c.call('POST', `/api/invitations/${t}/accept`);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return c;
}

// ---------- Contexte partagé ----------
let admin: Client, collab: Client, collab2: Client, projectId: number, columns: Record<string, number>;

test('P1 – premier projet : inscription, organisation, projet, saisie rapide, invitation', async () => {
  const c = client();
  const s = await c.call('POST', '/api/auth/signup', { name: 'Zahir', email: 'zahir@tala.fr', password: 'motdepasse1' });
  assert.equal(s.status, 200);
  assert.equal((await c.call('POST', '/api/orgs', { name: 'TALA' })).status, 200);
  // E-mail non vérifié : pas de projet.
  const blocked = await c.call('POST', '/api/projects', { name: 'X', target_date: '2027-04-12' });
  assert.equal(blocked.status, 403);
  await c.call('GET', `/api/auth/verify?token=${tokenIn((await lastMail('zahir@tala.fr')).body, 'token')}`);
  const me = await c.call('GET', '/api/me');
  assert.equal(me.data.org.role, 'admin'); // RG-01
  const p = await c.call('POST', '/api/projects', { name: 'Lancement', start_date: '2026-12-01', target_date: '2027-04-12', template: 'logiciel' });
  assert.equal(p.status, 200);
  projectId = p.data.id;
  const board = await c.call('GET', `/api/projects/${projectId}`);
  assert.equal(board.data.tickets.length, 0, 'un modèle ne crée aucun ticket');
  assert.deepEqual(board.data.columns.map((x: Json) => x.name), ['À faire', 'En cours', 'À tester', 'Fait'], '« Plus tard » et « Parking » sont remplacés par le backlog');
  columns = Object.fromEntries(board.data.columns.map((x: Json) => [x.name, x.id]));
  const titles = Array.from({ length: 10 }, (_, i) => `Ticket ${i + 1}`);
  const q = await c.call('POST', `/api/projects/${projectId}/tickets`, { titles });
  assert.equal(q.data.ids.length, 10);
  admin = c;
  collab = await invite(admin, 'souad@tala.fr', 'collaborateur', 'Souad');
  collab2 = await invite(admin, 'leo@tala.fr', 'collaborateur', 'Léo');
});

test('P2 – rejoindre une équipe : le collaborateur voit le projet et garde ses filtres', async () => {
  const r = await collab.call('GET', `/api/projects/${projectId}`);
  assert.equal(r.status, 200);
  assert.equal(r.data.role, 'collaborateur');
  await collab.call('PUT', `/api/projects/${projectId}/filters`, { assignee: String(r.data.me) });
  const again = await collab.call('GET', `/api/projects/${projectId}`);
  assert.equal(again.data.filters.assignee, String(r.data.me));
});

test('P3 – une journée : À faire → En cours → À tester → Fait, date « Fait », historique, décision', async () => {
  const board = (await collab.call('GET', `/api/projects/${projectId}`)).data;
  const t = board.tickets[0];
  const me = board.me;
  await collab.call('PATCH', `/api/tickets/${t.id}`, { assignee_id: me, column_id: columns['En cours'] });
  await collab.call('PATCH', `/api/tickets/${t.id}`, { column_id: columns['À tester'] });
  const done = await admin.call('PATCH', `/api/tickets/${t.id}`, { column_id: columns['Fait'] });
  assert.ok(done.data.ticket.done_at, 'date de passage en Fait enregistrée');
  const back = await admin.call('PATCH', `/api/tickets/${t.id}`, { column_id: columns['À tester'] });
  assert.equal(back.data.ticket.done_at, null, 'date effacée si le ticket revient en arrière');
  await admin.call('PATCH', `/api/tickets/${t.id}`, { column_id: columns['Fait'] });
  const hist = await admin.call('GET', `/api/tickets/${t.id}/history`);
  assert.ok(hist.data.entries.some((e: Json) => e.field === 'colonne' && e.new_value === 'Fait' && e.user_name === 'Zahir'));
  assert.ok(hist.data.entries.some((e: Json) => e.field === 'responsable' && e.new_value === 'Souad'));
  const dec = await collab.call('POST', `/api/projects/${projectId}/decisions`, { text: 'Paiement en 3 fois en V2', reason: 'Pas indispensable au lancement', decider_id: me });
  assert.equal(dec.status, 200);
  const list = await admin.call('GET', `/api/projects/${projectId}/decisions?q=V2`);
  assert.equal(list.data.decisions.length, 1);
  const summary = (await admin.call('GET', `/api/projects/${projectId}`)).data.summary;
  assert.equal(summary.done, 1); assert.equal(summary.total, 10);
});

test('Limite « en cours » : alerte, jamais blocage', async () => {
  const board = (await collab2.call('GET', `/api/projects/${projectId}`)).data;
  const mine = board.tickets.filter((t: Json) => !t.done_at).slice(1, 4);
  let last: Response | undefined;
  for (const t of mine) last = await collab2.call('PATCH', `/api/tickets/${t.id}`, { assignee_id: board.me, column_id: columns['En cours'] });
  assert.equal(last?.status, 200, 'pas de blocage');
  assert.ok(last?.data.warnings.some((w: Json) => w.includes('limite 2')), 'alerte au 3e ticket en cours');
});

// Envoi d'un fichier brut (comme le fait l'interface).
async function upload(c: Client, ticketId: number, name: string, data: Buffer, type: string, inline = false): Promise<Response> {
  const res = await fetch(`${base}/api/tickets/${ticketId}/attachments${inline ? '?inline=1' : ''}`, {
    method: 'POST', body: data,
    headers: { 'Content-Type': type, 'X-Requested-With': 'capj', 'X-Filename': encodeURIComponent(name), cookie: c.cookie },
  });
  return { status: res.status, data: await res.json(), headers: res.headers };
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('Description riche et pièces jointes : envoi, liste, téléchargement, droits, nettoyage', async () => {
  const board = (await collab.call('GET', `/api/projects/${projectId}`)).data;
  const t = board.tickets[1];
  // Image collée dans la description (signature PNG vérifiée), puis fichier joint.
  const img = await upload(collab, t.id, 'capture.png', PNG, 'image/png', true);
  assert.equal(img.status, 200, JSON.stringify(img.data));
  assert.equal(img.data.attachment.is_image, true);
  assert.equal((await upload(collab, t.id, 'faux.png', Buffer.from('<svg onload=alert(1)>'), 'image/png', true)).status, 400, 'une fausse image est refusée');
  const pdf = await upload(collab, t.id, 'cahier des charges é.pdf', Buffer.from('%PDF-1.4 test'), 'application/pdf');
  assert.equal(pdf.status, 200);
  const desc = `<p>Voir <b>maquette</b></p><img src="${img.data.attachment.url}">`;
  assert.equal((await collab.call('PATCH', `/api/tickets/${t.id}`, { description: desc })).status, 200);
  const fresh = (await admin.call('GET', `/api/projects/${projectId}`)).data;
  assert.equal(fresh.tickets.find((x: Json) => x.id === t.id).description, desc);
  assert.equal(fresh.attachment_counts[t.id], 1, 'les images collées ne comptent pas comme pièces jointes');
  // Liste et téléchargement (image affichable, autre fichier forcé en téléchargement).
  const list = await admin.call('GET', `/api/tickets/${t.id}/attachments`);
  assert.deepEqual(list.data.attachments.map((a: Json) => a.name), ['cahier des charges é.pdf']);
  const getImg = await fetch(base + img.data.attachment.url, { headers: { cookie: admin.cookie } });
  assert.equal(getImg.headers.get('content-type'), 'image/png');
  assert.ok(Buffer.from(await getImg.arrayBuffer()).equals(PNG));
  const getPdf = await fetch(base + pdf.data.attachment.url, { headers: { cookie: admin.cookie } });
  assert.equal(getPdf.headers.get('content-type'), 'application/octet-stream');
  assert.match(getPdf.headers.get('content-disposition') ?? '', /^attachment;/);
  assert.equal(await getPdf.text(), '%PDF-1.4 test');
  // Une autre organisation ne voit rien ; sans session, pas d'envoi.
  const other = await signupVerified('Curieux', 'curieux@autre.fr');
  assert.equal((await fetch(base + pdf.data.attachment.url, { headers: { cookie: other.cookie } })).status, 404);
  assert.equal((await upload(client(), t.id, 'x.txt', Buffer.from('x'), 'text/plain')).status, 401);
  // Taille maximale.
  assert.equal((await upload(collab, t.id, 'gros.bin', Buffer.alloc(10 * 1024 * 1024 + 1), 'application/octet-stream')).status, 413);
  // Un collaborateur ne retire que ses pièces jointes ; l'historique garde la trace.
  const adminFile = await upload(admin, t.id, 'note.txt', Buffer.from('hello'), 'text/plain');
  assert.equal((await collab.call('DELETE', `/api/attachments/${adminFile.data.attachment.id}`)).status, 403);
  assert.equal((await collab.call('DELETE', `/api/attachments/${pdf.data.attachment.id}`)).status, 200);
  const hist = (await admin.call('GET', `/api/tickets/${t.id}/history`)).data.entries;
  assert.ok(hist.some((e: Json) => e.field === 'pièce jointe' && e.old_value === 'cahier des charges é.pdf' && e.new_value === null));
  assert.ok(hist.some((e: Json) => e.field === 'description' && e.new_value === null), 'la description n\'est pas recopiée dans l\'historique');
  // Image retirée de la description : fichier supprimé.
  assert.equal((await collab.call('PATCH', `/api/tickets/${t.id}`, { description: '<p>Sans image</p>' })).status, 200);
  assert.equal((await fetch(base + img.data.attachment.url, { headers: { cookie: admin.cookie } })).status, 404);
  // Description vide normalisée.
  assert.equal((await collab.call('PATCH', `/api/tickets/${t.id}`, { description: '<p><br></p>' })).data.ticket.description, '');
});

test('Critère : un collaborateur ne supprime ni projet, ni n\'invite, ni ne retire un membre (API directe)', async () => {
  assert.equal((await collab.call('DELETE', `/api/projects/${projectId}`, { confirm_name: 'Lancement' })).status, 403);
  assert.equal((await collab.call('POST', '/api/org/invitations', { email: 'x@y.fr', role: 'collaborateur' })).status, 403);
  const members = (await admin.call('GET', '/api/org')).data.members;
  const leo = members.find((m: Json) => m.email === 'leo@tala.fr');
  assert.equal((await collab.call('DELETE', `/api/org/members/${leo.id}`)).status, 403);
  assert.equal((await collab.call('PATCH', `/api/org/members/${leo.id}`, { role: 'admin' })).status, 403);
  assert.equal((await collab.call('POST', '/api/org/billing/subscribe', { plan: 'equipe', card: '4242424242424242' })).status, 403);
  assert.equal((await collab.call('GET', '/api/org/billing')).status, 403, 'abonnement invisible pour un collaborateur');
  assert.equal((await admin.call('GET', '/api/org/billing')).status, 200);
  const org = await collab.call('GET', '/api/org');
  assert.equal(org.data.invitations.length, 0, 'les invitations ne sont pas exposées au collaborateur');
});

test('Critère : un collaborateur ne supprime que ses propres tickets ; annulation possible', async () => {
  const mine = await collab.call('POST', `/api/projects/${projectId}/tickets`, { title: 'Ticket de Souad' });
  const adminTicket = (await admin.call('GET', `/api/projects/${projectId}`)).data.tickets.find((t: Json) => t.title === 'Ticket 5');
  assert.equal((await collab.call('DELETE', `/api/tickets/${adminTicket.id}`)).status, 403);
  assert.equal((await collab.call('DELETE', `/api/tickets/${mine.data.ids[0]}`)).status, 200);
  assert.equal((await collab.call('POST', `/api/tickets/${mine.data.ids[0]}/restore`)).status, 200);
  assert.equal((await admin.call('DELETE', `/api/tickets/${mine.data.ids[0]}`)).status, 200, "l'admin supprime tous les tickets");
});

test('Critère : une organisation ne voit jamais les données d\'une autre', async () => {
  const other = await signupVerified('Intrus', 'intrus@autre.fr');
  await other.call('POST', '/api/orgs', { name: 'Autre' });
  const board = (await admin.call('GET', `/api/projects/${projectId}`)).data;
  const t = board.tickets[0];
  const d = (await admin.call('GET', `/api/projects/${projectId}/decisions`)).data.decisions[0];
  const col = board.columns[0];
  const checks: [string, string, unknown?][] = [
    ['GET', `/api/projects/${projectId}`], ['PATCH', `/api/projects/${projectId}`, { name: 'pirate' }], ['DELETE', `/api/projects/${projectId}`, { confirm_name: 'Lancement' }],
    ['POST', `/api/projects/${projectId}/duplicate`], ['GET', `/api/projects/${projectId}/decisions`], ['POST', `/api/projects/${projectId}/decisions`, { text: 'x' }],
    ['POST', `/api/projects/${projectId}/tickets`, { title: 'x' }], ['PATCH', `/api/tickets/${t.id}`, { title: 'pirate' }], ['DELETE', `/api/tickets/${t.id}`],
    ['GET', `/api/tickets/${t.id}/history`], ['POST', `/api/tickets/${t.id}/restore`], ['DELETE', `/api/decisions/${d.id}`],
    ['PATCH', `/api/columns/${col.id}`, { name: 'x' }], ['DELETE', `/api/columns/${col.id}`], ['POST', `/api/projects/${projectId}/columns`, { name: 'x' }],
    ['PUT', `/api/projects/${projectId}/columns/order`, { ids: [] }], ['POST', `/api/projects/${projectId}/domains`, { name: 'x' }],
    ['PATCH', `/api/domains/${board.domains[0].id}`, { name: 'x' }], ['DELETE', `/api/types/${board.types[0].id}`],
    ['PUT', `/api/projects/${projectId}/filters`, {}], ['GET', `/api/projects/${projectId}/events`], ['POST', `/api/trash/${projectId}/restore`],
    ['POST', `/api/projects/${projectId}/caps`, { target_date: '2027-05-01' }], ['PATCH', `/api/caps/${board.caps[0].id}`, { name: 'pirate' }],
    ['DELETE', `/api/caps/${board.caps[0].id}`], ['POST', `/api/caps/${board.caps[0].id}/close`, {}],
  ];
  for (const [m, p, b] of checks) {
    const r = await other.call(m, p, b);
    assert.ok([403, 404].includes(r.status), `${m} ${p} → ${r.status}`);
  }
  const list = await other.call('GET', '/api/projects');
  assert.equal(list.data.projects.length, 0);
  // Impossible de s'assigner un ticket ou un décideur d'une autre organisation.
  const intrusId = (await other.call('GET', '/api/me')).data.user.id;
  assert.equal((await admin.call('PATCH', `/api/tickets/${t.id}`, { assignee_id: intrusId })).status, 400);
  const fresh = (await admin.call('GET', `/api/projects/${projectId}`)).data;
  assert.equal(fresh.project.name, 'Lancement');
});

test('Critère : le dernier admin ne peut être ni retiré ni rétrogradé (RG-02)', async () => {
  const me = (await admin.call('GET', '/api/me')).data.user.id;
  assert.equal((await admin.call('PATCH', `/api/org/members/${me}`, { role: 'collaborateur' })).status, 409);
  assert.equal((await admin.call('DELETE', `/api/org/members/${me}`)).status, 409);
});

test('P4 – gérer l\'équipe : changer un rôle, retirer un membre (tickets « Non assigné », RG-03/RG-04)', async () => {
  const org = (await admin.call('GET', '/api/org')).data;
  const leo = org.members.find((m: Json) => m.email === 'leo@tala.fr');
  const leoTicket = await collab2.call('POST', `/api/projects/${projectId}/tickets`, { title: 'Créé par Léo', assignee_id: leo.id });
  assert.equal((await admin.call('PATCH', `/api/org/members/${leo.id}`, { role: 'admin' })).status, 200);
  assert.equal((await admin.call('PATCH', `/api/org/members/${leo.id}`, { role: 'collaborateur' })).status, 200);
  assert.equal((await admin.call('DELETE', `/api/org/members/${leo.id}`)).status, 200);
  const board = (await admin.call('GET', `/api/projects/${projectId}`)).data;
  assert.equal(board.tickets.filter((t: Json) => t.assignee_id === leo.id).length, 0, 'tickets passés « Non assigné »');
  const t = board.tickets.find((x: Json) => x.id === leoTicket.data.ids[0]);
  assert.equal(t.author_id, leo.id, 'auteur d\'origine conservé');
  const hist = (await admin.call('GET', `/api/tickets/${t.id}/history`)).data;
  assert.equal(hist.author, 'Léo');
  assert.equal((await collab.call('DELETE', `/api/tickets/${t.id}`)).status, 403, 'RG-04 : seul un admin peut le supprimer');
  assert.equal((await collab2.call('GET', `/api/projects/${projectId}`)).status, 404, 'Léo n\'a plus accès');
});

test('Temps réel : un déplacement apparaît chez un autre membre en moins de 2 secondes', async () => {
  const board = (await admin.call('GET', `/api/projects/${projectId}`)).data;
  const t = board.tickets.find((x: Json) => x.column_id === columns['À faire']);
  const received = new Promise<number>((resolve, reject) => {
    const req = http.get(`${base}/api/projects/${projectId}/events`, { headers: { cookie: collab.cookie } }, (res) => {
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => { if (chunk.includes('"changed"')) { resolve(Date.now()); req.destroy(); } });
    });
    req.on('error', () => {});
    setTimeout(() => reject(new Error('aucun événement reçu')), 3000);
  });
  await new Promise((r) => setTimeout(r, 100));
  const start = Date.now();
  await admin.call('PATCH', `/api/tickets/${t.id}`, { column_id: columns['En cours'] });
  const at = await received;
  assert.ok(at - start < 2000, `${at - start} ms`);
});

test('Caps et backlog : cap en cours, backlog sans date, sortie du cap, clôture', async () => {
  const load = async () => (await admin.call('GET', `/api/projects/${projectId}`)).data;
  let board = await load();
  assert.equal(board.caps.length, 1, 'un projet naît avec un Cap 1');
  const cap1 = board.caps[0];
  assert.equal(cap1.name, 'Cap 1'); assert.equal(cap1.target_date, '2027-04-12'); assert.equal(board.active_cap_id, cap1.id);
  assert.equal(board.summary.active_cap.id, cap1.id, 'le compte à rebours porte sur le cap en cours');
  assert.ok(board.tickets.every((t: Json) => t.cap_id === cap1.id), 'sans précision, un ticket entre dans le cap en cours');

  // Backlog : un ticket sans date ne compte pas dans l'avancement.
  const totalBefore = board.summary.total;
  const blId = (await collab.call('POST', `/api/projects/${projectId}/tickets`, { titles: ['Idée sans date'], cap_id: null })).data.ids[0];
  board = await load();
  assert.equal(board.tickets.find((t: Json) => t.id === blId).cap_id, null);
  assert.equal(board.summary.total, totalBefore, 'le backlog ne compte pas dans le cap');

  // Deuxième cap après la date cible du projet : alerte, confirmation explicite, et la date cible ne bouge pas.
  const refused = await collab.call('POST', `/api/projects/${projectId}/caps`, { name: 'Cap 2', target_date: '2027-06-30' });
  assert.equal(refused.status, 409); assert.equal(refused.data.code, 'CAP_OVERRUN');
  const cap2 = await collab.call('POST', `/api/projects/${projectId}/caps`, { name: 'Cap 2', target_date: '2027-06-30', confirm_overrun: true });
  assert.equal(cap2.status, 200, 'un collaborateur peut ajouter un cap, en confirmant le dépassement');
  assert.equal((await admin.call('POST', `/api/projects/${projectId}/caps`, { target_date: 'demain' })).status, 400);
  board = await load();
  assert.equal(board.project.target_date, '2027-04-12', 'la date cible est un engagement : elle ne suit pas les caps');
  assert.equal(board.summary.end_date, '2027-06-30', 'la fin prévue est la date du dernier cap');
  assert.equal(board.summary.overrun_days, 79);
  assert.equal(board.caps[1].start_date, '2027-04-13', 'un cap commence au lendemain du précédent');
  // Pilotage : chaque cap a sa propre courbe, sur ses dates et ses tickets.
  const [bd1, bd2] = [board.burndowns[cap1.id], board.burndowns[cap2.data.id]];
  assert.equal(bd1.total, board.caps[0].total); assert.ok(bd1.total > 0); assert.equal(bd1.points.at(-1).day, '2027-04-12');
  assert.equal(bd2.total, 0); assert.equal(bd2.points[0].day, '2027-04-13'); assert.equal(bd2.points.at(-1).day, '2027-06-30');
  assert.equal((await admin.call('PATCH', `/api/caps/${cap2.data.id}`, { name: 'Cap 2 bis', target_date: '2027-06-30', description: '  Imports et exports EDI  ' })).status, 200, 'date inchangée : pas de nouvelle confirmation');
  assert.equal((await load()).caps.find((x: Json) => x.id === cap2.data.id).description, 'Imports et exports EDI', 'description du cap enregistrée');

  // Entrer dans un cap, puis en sortir : retour en première colonne, historique « cap ».
  const into = await admin.call('PATCH', `/api/tickets/${blId}`, { cap_id: cap1.id, column_id: columns['En cours'] });
  assert.equal(into.data.ticket.cap_id, cap1.id); assert.equal(into.data.ticket.column_id, columns['En cours']);
  const out = await admin.call('PATCH', `/api/tickets/${blId}`, { cap_id: null });
  assert.equal(out.data.ticket.cap_id, null); assert.equal(out.data.ticket.column_id, columns['À faire']);
  const hist = (await admin.call('GET', `/api/tickets/${blId}/history`)).data.entries;
  assert.ok(hist.some((e: Json) => e.field === 'cap' && e.old_value === 'Cap 1' && e.new_value === 'Réserve'));

  // Clôture : seul le cap en cours ; les non faits passent au cap suivant ; le bilan est gardé.
  assert.equal((await admin.call('POST', `/api/caps/${cap2.data.id}/close`, {})).status, 409, 'seul le cap en cours se clôture');
  board = await load();
  const mine = board.tickets.filter((t: Json) => t.cap_id === cap1.id);
  const doneOnes = mine.filter((t: Json) => t.done_at);
  const close = await collab.call('POST', `/api/caps/${cap1.id}/close`, { unfinished: 'next' });
  assert.equal(close.status, 200);
  assert.equal(close.data.moved, mine.length - doneOnes.length);
  board = await load();
  let closed = board.caps.find((x: Json) => x.id === cap1.id);
  assert.ok(closed.closed_at); assert.equal(closed.left_count, mine.length - doneOnes.length); assert.equal(closed.done, doneOnes.length);
  assert.equal(board.active_cap_id, cap2.data.id, 'le cap suivant démarre');
  // Clôture anticipée : le cap finit aujourd'hui (date prévue gardée) et le cap suivant est avancé d'autant (même durée).
  const today = D.todayIso();
  const gain = D.daysUntil('2027-04-12', today);
  assert.equal(closed.target_date, today); assert.equal(closed.planned_target_date, '2027-04-12');
  assert.equal(close.data.next_advanced_days, gain);
  assert.equal(board.caps.find((x: Json) => x.id === cap2.data.id).target_date, D.addDays('2027-06-30', -gain));
  assert.equal(board.caps.find((x: Json) => x.id === cap2.data.id).start_date, D.addDays(today, 1), 'le cap suivant commence le lendemain de la clôture');

  // Rouvrir : admin seulement, dernier cap clôturé ; tickets reportés et date du cap suivant reviennent.
  assert.equal((await collab.call('POST', `/api/caps/${cap1.id}/reopen`)).status, 403, 'réservé aux admins');
  assert.equal((await admin.call('POST', `/api/caps/${cap2.data.id}/reopen`)).status, 409, 'cap déjà ouvert');
  const reopen = await admin.call('POST', `/api/caps/${cap1.id}/reopen`);
  assert.equal(reopen.status, 200); assert.equal(reopen.data.moved_back, mine.length - doneOnes.length);
  board = await load();
  const back = board.caps.find((x: Json) => x.id === cap1.id);
  assert.equal(back.closed_at, null); assert.equal(back.target_date, '2027-04-12'); assert.equal(back.planned_target_date, null);
  assert.equal(board.caps.find((x: Json) => x.id === cap2.data.id).target_date, '2027-06-30', 'le cap suivant reprend sa date');
  assert.equal(board.active_cap_id, cap1.id, 'le cap rouvert redevient le cap en cours');
  assert.equal(board.tickets.filter((t: Json) => t.cap_id === cap1.id).length, mine.length, 'les tickets reportés reviennent');

  // Nouvelle clôture, sans avancer le cap suivant.
  const close2 = await collab.call('POST', `/api/caps/${cap1.id}/close`, { unfinished: 'next', advance_next: false });
  assert.equal(close2.status, 200); assert.equal(close2.data.next_advanced_days, 0);
  board = await load();
  closed = board.caps.find((x: Json) => x.id === cap1.id);
  assert.ok(closed.closed_at);
  assert.equal(board.caps.find((x: Json) => x.id === cap2.data.id).target_date, '2027-06-30');

  // Un cap clôturé est figé tant qu'il n'est pas rouvert, même pour un admin.
  for (const body of [{ name: 'Renommé' }, { description: 'Réécrite' }, { target_date: '2027-05-01' }]) {
    assert.equal((await admin.call('PATCH', `/api/caps/${cap1.id}`, body)).status, 409, `cap clôturé : ${Object.keys(body)[0]} figé`);
  }
  const frozen = (await load()).caps.find((x: Json) => x.id === cap1.id);
  assert.deepEqual([frozen.name, frozen.description, frozen.target_date], [closed.name, closed.description, closed.target_date]);

  // Un cap clôturé ne reçoit plus de tickets, ne perd pas les siens et ne se supprime pas.
  assert.equal((await admin.call('PATCH', `/api/tickets/${blId}`, { cap_id: cap1.id })).status, 409);
  if (doneOnes.length) assert.equal((await admin.call('PATCH', `/api/tickets/${doneOnes[0].id}`, { cap_id: null })).status, 409);
  assert.equal((await admin.call('DELETE', `/api/caps/${cap1.id}`)).status, 409);
  assert.equal((await admin.call('DELETE', `/api/caps/${cap2.data.id}`)).status, 409, 'on garde au moins un cap ouvert');
});

test('Projets : limite de l\'offre Gratuit, archivage, duplication sans tickets, corbeille', async () => {
  // Offre Gratuit : 2 projets actifs. On complète jusqu'à la limite, le suivant est refusé.
  const extra: number[] = [];
  for (;;) {
    const r = await admin.call('POST', '/api/projects', { name: `Projet ${extra.length + 2}`, target_date: '2027-06-01' });
    if (r.status !== 200) { assert.equal(r.status, 402); assert.equal(r.data.code, 'PLAN_LIMIT'); break; }
    extra.push(r.data.id);
    assert.ok(extra.length <= 1, 'Gratuit = 2 projets actifs');
  }
  assert.equal((await admin.call('POST', '/api/org/billing/subscribe', { plan: 'demarrage', cycle: 'mensuel', card: '4242424242424242' })).data.code, 'FREE_PLAN', 'Gratuit ne se paie pas');
  const sub = await admin.call('POST', '/api/org/billing/subscribe', { plan: 'equipe', cycle: 'annuel', card: '4242 4242 4242 4242' });
  assert.equal(sub.status, 200);
  for (const id of extra) await admin.call('PATCH', `/api/projects/${id}`, { archived: true });
  const billing = (await admin.call('GET', '/api/org/billing')).data;
  assert.equal(billing.invoices[0].amount_ht, 290, '2 mois offerts en annuel (Équipe 29 € × 10)');
  assert.deepEqual(billing.plans.map((x: Json) => [x.key, x.price, x.members, x.projects]),
    [['demarrage', 0, 3, 2], ['equipe', 29, 15, null], ['illimite', 79, null, null]]);
  assert.equal((await admin.call('POST', '/api/org/billing/subscribe', { plan: 'structure', card: '4242424242424242' })).status, 400, 'offre Structure retirée de la vente');
  const inv = await admin.call('GET', `/api/org/invoices/${billing.invoices[0].id}`);
  assert.ok(String(inv.data).includes('Facture'));
  const dup = await collab.call('POST', `/api/projects/${projectId}/duplicate`, { name: 'Copie' });
  assert.equal(dup.status, 200);
  const copy = (await collab.call('GET', `/api/projects/${dup.data.id}`)).data;
  assert.equal(copy.tickets.length, 0); assert.equal(copy.columns.length, 4); assert.ok(copy.domains.length > 0);
  assert.equal(copy.caps.length, 2, 'les caps (noms et dates) font partie de la structure'); assert.ok(copy.caps.every((x: Json) => !x.closed_at));
  assert.equal((await collab.call('PATCH', `/api/projects/${dup.data.id}`, { archived: true })).status, 200, 'archiver : collaborateur autorisé');
  assert.equal((await collab.call('POST', `/api/projects/${dup.data.id}/tickets`, { title: 'x' })).status, 409, 'projet archivé en lecture seule');
  assert.equal((await admin.call('DELETE', `/api/projects/${dup.data.id}`, { confirm_name: 'mauvais nom' })).status, 400);
  assert.equal((await admin.call('DELETE', `/api/projects/${dup.data.id}`, { confirm_name: 'Copie' })).status, 200);
  const trash = (await admin.call('GET', '/api/trash')).data.projects;
  assert.equal(trash.length, 1);
  assert.equal((await admin.call('POST', `/api/trash/${dup.data.id}/restore`)).status, 200);
  assert.equal((await admin.call('POST', '/api/org/billing/subscribe', { plan: 'equipe', card: '4000000000000002' })).status, 402, 'carte refusée');
});

test('offre Gratuit : pas d\'essai, pas de lecture seule dans le temps', async () => {
  const c = await signupVerified('Marie', 'marie@asso.fr');
  await c.call('POST', '/api/orgs', { name: 'Asso' });
  const me = (await c.call('GET', '/api/me')).data.org;
  assert.equal(me.plan, 'demarrage'); assert.equal(me.sub_status, 'free'); assert.equal(me.read_only, false);
  const p = await c.call('POST', '/api/projects', { name: 'Fête', target_date: '2027-06-21', template: 'evenement' });
  await c.call('POST', '/api/dev/expire-trial'); // ancienne échéance d'essai : sans effet sur l'offre gratuite
  assert.equal((await c.call('POST', `/api/projects/${p.data.id}/tickets`, { title: 'x' })).status, 200);
  assert.equal((await c.call('GET', '/api/me')).data.org.read_only, false);
});

test('Abonnement : mensuel résiliable à l\'échéance, rappel avant renouvellement annuel', async () => {
  const c = await signupVerified('Léa', 'lea@studio.fr');
  await c.call('POST', '/api/orgs', { name: 'Studio' });
  // Mensuel : résiliation sans frais, effective à la fin de la période payée.
  assert.equal((await c.call('POST', '/api/org/billing/subscribe', { plan: 'equipe', cycle: 'mensuel', card: '4242424242424242' })).status, 200);
  let b = (await c.call('GET', '/api/org/billing')).data;
  assert.ok(b.period_end > Date.now() + 27 * 86400000 && b.period_end < Date.now() + 32 * 86400000, 'échéance dans un mois');
  assert.equal(b.invoices[0].amount_ht, 29);
  assert.equal((await c.call('POST', '/api/org/billing/cancel')).status, 200);
  b = (await c.call('GET', '/api/org/billing')).data;
  assert.equal(b.cancel_at_period_end, true);
  assert.equal(b.read_only, false, 'accès complet jusqu\'à l\'échéance');
  assert.equal((await c.call('POST', '/api/org/billing/resume')).status, 200);
  assert.equal((await c.call('POST', '/api/org/billing/cancel')).status, 200);
  await c.call('POST', '/api/dev/period-end', { days: -1 });
  await c.call('POST', '/api/dev/billing-jobs');
  b = (await c.call('GET', '/api/org/billing')).data;
  assert.equal(b.sub_status, 'free'); assert.equal(b.plan, 'demarrage', 'retour à l\'offre gratuite après l\'échéance');
  assert.equal(b.read_only, false, 'pas de lecture seule');
  // Annuel : renouvellement automatique, rappel une seule fois par échéance, 45 jours avant.
  assert.equal((await c.call('POST', '/api/org/billing/subscribe', { plan: 'illimite', cycle: 'annuel', card: '4242424242424242' })).status, 200);
  b = (await c.call('GET', '/api/org/billing')).data;
  assert.equal(b.read_only, false);
  assert.equal(b.invoices[0].amount_ht, 790, 'annuel = 10 mois');
  const notices = async () => (await c.call('GET', '/api/dev/mails')).data.mails
    .filter((m: Json) => m.to_email === 'lea@studio.fr' && /sera renouvelé/.test(m.subject));
  await c.call('POST', '/api/dev/billing-jobs');
  assert.equal((await notices()).length, 0, 'pas de rappel à un an de l\'échéance');
  await c.call('POST', '/api/dev/period-end', { days: 40 });
  await c.call('POST', '/api/dev/billing-jobs');
  await c.call('POST', '/api/dev/billing-jobs');
  const sent = await notices();
  assert.equal(sent.length, 1, 'un seul rappel par échéance');
  assert.match(sent[0].body, /VOUS POUVEZ VOUS OPPOSER À CE RENOUVELLEMENT/);
  // Échéance passée sans résiliation : nouvelle facture et nouvelle période d'un an.
  await c.call('POST', '/api/dev/period-end', { days: -1 });
  await c.call('POST', '/api/dev/billing-jobs');
  b = (await c.call('GET', '/api/org/billing')).data;
  assert.equal(b.sub_status, 'active');
  assert.equal(b.invoices.length, 3);
  assert.ok(b.period_end > Date.now() + 360 * 86400000);
  assert.equal((await collab.call('POST', '/api/org/billing/cancel')).status, 403, 'résiliation réservée aux admins');
});

test('Fin d\'abonnement : retour à l\'offre Gratuit, sans lecture seule ni suppression des données', async () => {
  const c = await signupVerified('Nina', 'nina@collectif.fr');
  await c.call('POST', '/api/orgs', { name: 'Collectif' });
  await c.call('POST', '/api/projects', { name: 'Expo', target_date: '2027-06-01' });
  assert.equal((await c.call('POST', '/api/org/billing/subscribe', { plan: 'illimite', card: '4242424242424242' })).status, 200);
  await c.call('POST', '/api/org/billing/cancel');
  await c.call('POST', '/api/dev/period-end', { days: -91 });
  await c.call('POST', '/api/dev/billing-jobs');
  await c.call('POST', '/api/dev/billing-jobs');
  const b = (await c.call('GET', '/api/org/billing')).data;
  assert.equal(b.plan, 'demarrage'); assert.equal(b.sub_status, 'free'); assert.equal(b.read_only, false);
  const mails = (await c.call('GET', '/api/dev/mails')).data.mails.filter((m: Json) => m.to_email === 'nina@collectif.fr' && /seront supprimées/.test(m.subject));
  assert.equal(mails.length, 0, 'aucun avertissement de suppression');
  assert.ok((await c.call('GET', '/api/me')).data.org, 'organisation conservée');
});

test('Limite de membres de l\'offre : invitation bloquée avec message', async () => {
  const c = await signupVerified('Paul', 'paul@agence.fr');
  await c.call('POST', '/api/orgs', { name: 'Agence' });
  for (let i = 1; i <= 2; i++) assert.equal((await c.call('POST', '/api/org/invitations', { email: `m${i}@agence.fr`, role: 'collaborateur' })).status, 200);
  const r = await c.call('POST', '/api/org/invitations', { email: 'm3@agence.fr', role: 'collaborateur' });
  assert.equal(r.status, 402); assert.match(r.data.error, /3 membres/);
});

test('Sécurité : mot de passe oublié (usage unique), limitation des tentatives, CSRF', async () => {
  const c = client();
  await c.call('POST', '/api/auth/forgot', { email: 'souad@tala.fr' });
  const t = tokenIn((await lastMail('souad@tala.fr')).body, 'token');
  assert.equal((await c.call('POST', '/api/auth/reset', { token: t, password: 'nouveau-mdp' })).status, 200);
  assert.equal((await c.call('POST', '/api/auth/reset', { token: t, password: 'encore-un' })).status, 400, 'lien à usage unique');
  assert.equal((await c.call('POST', '/api/auth/login', { email: 'souad@tala.fr', password: 'nouveau-mdp' })).status, 200);
  const bad = client();
  for (let i = 0; i < 5; i++) assert.equal((await bad.call('POST', '/api/auth/login', { email: 'zahir@tala.fr', password: 'faux' })).status, 401);
  assert.equal((await bad.call('POST', '/api/auth/login', { email: 'zahir@tala.fr', password: 'motdepasse1' })).status, 429, 'bloqué 15 minutes');
  const csrf = await admin.call('POST', `/api/projects/${projectId}/tickets`, { title: 'x' }, { 'X-Requested-With': '' });
  assert.equal(csrf.status, 403);
});

test('Jours ouvrés : week-ends et jours fériés français exclus', () => {
  const p = { workdays: '1,2,3,4,5', exclude_holidays: 1 };
  assert.equal(D.isWorkday('2026-12-25', p), false); // Noël
  assert.equal(D.isWorkday('2027-03-29', p), false); // lundi de Pâques 2027
  assert.equal(D.isWorkday('2027-05-06', p), false); // Ascension 2027
  assert.equal(D.isWorkday('2026-12-26', p), false); // samedi
  assert.equal(D.isWorkday('2026-12-28', p), true);
  assert.equal(D.workdaysBetween('2026-12-21', '2026-12-27', p).length, 4);
});

test('Courbe : alerte si le réel dépasse l\'idéal 2 jours ouvrés de suite', () => {
  const p = { start_date: '2026-11-30', target_date: '2026-12-11', workdays: '1,2,3,4,5', exclude_holidays: 1 };
  const tickets = Array.from({ length: 10 }, () => ({ created_at: '2026-11-30 08:00:00', done_at: null, in_scope: 1 }));
  assert.equal(D.burndown(p, tickets, '2026-12-03').alert, true);
  const good = tickets.map((t, i) => ({ ...t, done_at: i < 5 ? '2026-11-30T10:00:00Z' : null }));
  assert.equal(D.burndown(p, good, '2026-12-03').alert, false);
});

test('Courbe : un cap clôturé en retard va jusqu\'à sa clôture, l\'idéal reste à zéro après la date cible', () => {
  const p = { start_date: '2026-11-30', target_date: '2026-12-04', end_date: '2026-12-08', workdays: '1,2,3,4,5', exclude_holidays: 1 };
  const tickets = ['2026-12-02', '2026-12-08'].map((d) => ({ created_at: '2026-11-30 08:00:00', done_at: `${d}T10:00:00Z`, in_scope: 1 }));
  const { points } = D.burndown(p, tickets, '2026-12-20');
  assert.deepEqual(points.map((x) => x.actual), [2, 2, 1, 1, 1, 1, 0]);
  assert.deepEqual(points.map((x) => x.ideal), [2, 1.5, 1, 0.5, 0, 0, 0]);
  // Clôture un dimanche : ce jour figure sur la courbe, avec les tickets finis le week-end.
  const dimanche = D.burndown({ ...p, end_date: '2026-12-06' }, [{ ...tickets[1], done_at: '2026-12-06T10:00:00Z' }], '2026-12-20').points.at(-1);
  assert.deepEqual(dimanche, { day: '2026-12-06', ideal: 0, actual: 0 });
});

test('Production : contrôle de santé et bêta gratuite (pas de paiement simulé, pas de lecture seule)', async () => {
  const health = await client().call('GET', '/api/health');
  assert.equal(health.status, 200); assert.equal(health.data.ok, true);
  // Une seconde application en mode bêta, sur la même base.
  const beta = createApp({ databaseUrl: process.env.DATABASE_URL_TEST, dev: true, quiet: true, mailer: null, paiement: 'beta', jobs: false });
  await new Promise<void>((r) => beta.server.listen(0, r));
  const url = `http://localhost:${(beta.server.address() as AddressInfo).port}`;
  try {
    const call = (method: string, path: string, body?: unknown) => fetch(url + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'capj', cookie: admin.cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
    const billing = (await (await call('GET', '/api/org/billing')).json()) as Json;
    assert.equal(billing.paiement, 'beta');
    const sub = await call('POST', '/api/org/billing/subscribe', { plan: 'equipe', cycle: 'mensuel', card: '4242 4242 4242 4242' });
    assert.equal(sub.status, 503, 'aucun paiement simulé en bêta');
  } finally { await new Promise<void>((r) => beta.server.close(() => r())); }
});

test('Commentaires : ajout, lecture, modification par l\'auteur, suppression (auteur ou admin), isolation', async () => {
  // Le test « Sécurité » a changé le mot de passe de Souad (ce qui ferme ses sessions) : on la reconnecte.
  assert.equal((await collab.call('POST', '/api/auth/login', { email: 'souad@tala.fr', password: 'nouveau-mdp' })).status, 200);
  const board = (await collab.call('GET', `/api/projects/${projectId}`)).data;
  const t = board.tickets[0];
  assert.equal((await collab.call('POST', `/api/tickets/${t.id}/comments`, { body: '   ' })).status, 400, 'commentaire vide refusé');
  const c1 = await collab.call('POST', `/api/tickets/${t.id}/comments`, { body: 'Je prends ce ticket.\nRetour demain.' });
  assert.equal(c1.status, 200);
  const c2 = await admin.call('POST', `/api/tickets/${t.id}/comments`, { body: 'OK pour moi' }); // (Léo a quitté l'équipe au test P4)
  const list = (await admin.call('GET', `/api/tickets/${t.id}/comments`)).data.comments;
  assert.equal(list.length, 2);
  assert.equal(list[0].body, 'Je prends ce ticket.\nRetour demain.', 'retours à la ligne conservés, ordre chronologique');
  assert.equal(list[0].author_name, 'Souad');
  assert.equal(list[0].can_edit, false, "l'admin ne modifie pas le commentaire d'un autre");
  assert.equal(list[0].can_delete, true, "l'admin peut le supprimer");
  assert.equal((await admin.call('PATCH', `/api/comments/${c1.data.id}`, { body: 'pirate' })).status, 403, "seul l'auteur modifie");
  assert.equal((await collab.call('PATCH', `/api/comments/${c2.data.id}`, { body: 'pirate' })).status, 403);
  assert.equal((await collab.call('DELETE', `/api/comments/${c2.data.id}`)).status, 403, "un collaborateur ne supprime pas le commentaire d'un autre");
  assert.equal((await collab.call('PATCH', `/api/comments/${c1.data.id}`, { body: 'Je prends ce ticket.' })).status, 200);
  const edited = (await collab.call('GET', `/api/tickets/${t.id}/comments`)).data.comments[0];
  assert.equal(edited.body, 'Je prends ce ticket.'); assert.ok(edited.updated_at, 'marqué comme modifié');
  assert.equal((await admin.call('GET', `/api/projects/${projectId}`)).data.comment_counts[t.id], 2, 'compteur affiché sur la carte');
  // Une autre organisation ne voit ni ne touche rien.
  const other = await signupVerified('Curieux', 'curieux@ailleurs.fr');
  await other.call('POST', '/api/orgs', { name: 'Ailleurs' });
  for (const [m, p, b] of [['GET', `/api/tickets/${t.id}/comments`], ['POST', `/api/tickets/${t.id}/comments`, { body: 'x' }], ['PATCH', `/api/comments/${c1.data.id}`, { body: 'x' }], ['DELETE', `/api/comments/${c1.data.id}`]] as [string, string, unknown?][]) {
    assert.ok([403, 404].includes((await other.call(m, p, b)).status), `${m} ${p}`);
  }
  assert.equal((await admin.call('DELETE', `/api/comments/${c1.data.id}`)).status, 200, "l'admin supprime");
  assert.equal((await admin.call('GET', `/api/tickets/${t.id}/comments`)).data.comments.length, 1);
  // Ajout et suppression notés dans l'historique du ticket, avec un extrait.
  const hist = (await admin.call('GET', `/api/tickets/${t.id}/history`)).data.entries;
  assert.ok(hist.some((e: Json) => e.field === 'commentaire' && e.new_value === 'Je prends ce ticket. Retour demain.' && e.user_name === 'Souad'), 'ajout dans l\'historique');
  assert.ok(hist.some((e: Json) => e.field === 'commentaire supprimé' && e.old_value === 'Je prends ce ticket.' && e.user_name === 'Zahir'), 'suppression dans l\'historique');
});

// Faux Stripe en mémoire : enregistre les appels et simule abonnements, prix et sessions de paiement.
function fakeStripe() {
  const calls: { method: string; path: string; params?: Json }[] = [];
  const prices: StripeObject[] = [];
  const subs: Record<string, StripeObject> = {};
  let n = 0;
  const client: StripeClient = {
    async get(path: string, params?: Json) {
      calls.push({ method: 'GET', path, params });
      if (path === '/prices') return { data: prices.filter((p) => params?.lookup_keys?.includes(p.lookup_key)) };
      if (path.startsWith('/products/')) throw new StripeError('No such product', 404);
      if (path === '/tax_rates') return { data: [] };
      if (path.startsWith('/checkout/sessions/')) return { id: path.split('/').pop(), status: 'complete', subscription: 'sub_1', metadata: calls.find((c) => c.path === '/checkout/sessions')!.params.metadata };
      if (path.startsWith('/subscriptions/')) return subs[path.split('/').pop()!];
      throw new Error(`GET ${path} non simulé`);
    },
    async post(path: string, params?: Json) {
      calls.push({ method: 'POST', path, params });
      if (path === '/prices') { const p = { id: `price_${++n}`, ...params }; prices.push(p); return p; }
      if (path === '/customers') return { id: 'cus_test', ...params };
      if (path === '/products' || path === '/tax_rates') return { id: `${path.slice(1, 4)}_${++n}`, ...params };
      if (path === '/checkout/sessions') {
        const price = prices.find((p) => p.id === params!.line_items[0].price)!;
        const trialEnd = params!.subscription_data.trial_end;
        subs.sub_1 = { id: 'sub_1', status: trialEnd ? 'trialing' : 'active', customer: 'cus_test', cancel_at_period_end: false, metadata: { org_id: String(params!.metadata.org_id) },
          items: { data: [{ id: 'si_1', current_period_end: trialEnd ?? Math.floor(Date.now() / 1000) + 30 * 86400, price: { id: price.id, metadata: price.metadata } }] } };
        return { id: 'cs_test_0123456789', url: 'https://checkout.stripe.test/c/cs_test_0123456789' };
      }
      if (path.startsWith('/subscriptions/')) { const s = subs[path.split('/').pop()!]; Object.assign(s, { cancel_at_period_end: params!.cancel_at_period_end ?? s.cancel_at_period_end }); return s; }
      if (path === '/billing_portal/sessions') return { url: 'https://billing.stripe.test/p/1' };
      throw new Error(`POST ${path} non simulé`);
    },
    async del(path) { calls.push({ method: 'DELETE', path }); const s = subs[path.split('/').pop()!]; s.status = 'canceled'; return s; },
  };
  return { client, calls, subs };
}

test('Stripe : page de paiement, retour, webhooks signés (facture, échec, fin), résiliation, portail', async () => {
  const owner = await signupVerified('Inès', 'ines@stripe.test');
  assert.equal((await owner.call('POST', '/api/orgs', { name: 'Atelier Stripe' })).status, 200);
  const fake = fakeStripe();
  const secret = 'whsec_test_capj';
  const app2 = createApp({ databaseUrl: process.env.DATABASE_URL_TEST, dev: true, quiet: true, mailer: null, paiement: 'stripe', stripe: fake.client, stripeWebhookSecret: secret, jobs: false });
  await new Promise<void>((r) => app2.server.listen(0, r));
  const url = `http://localhost:${(app2.server.address() as AddressInfo).port}`;
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(url + path, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'capj', cookie: owner.cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text(); let data: Json; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, headers: res.headers };
  };
  const webhook = (event: Json, sig?: string) => {
    const payload = JSON.stringify(event);
    return fetch(url + '/api/stripe/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': sig ?? signWebhook(payload, secret) }, body: payload });
  };
  try {
    // 1. Choix de l'offre Équipe mensuelle : prix créé (29 € HT, TVA en sus), paiement immédiat, page Stripe renvoyée.
    const sub = await call('POST', '/api/org/billing/subscribe', { plan: 'equipe', cycle: 'mensuel' });
    assert.equal(sub.status, 200, JSON.stringify(sub.data));
    assert.match(sub.data.url, /^https:\/\/checkout\.stripe\.test\//);
    const price = fake.calls.find((c) => c.method === 'POST' && c.path === '/prices')!.params;
    assert.equal(price.unit_amount, 2900); assert.equal(price.recurring.interval, 'month'); assert.equal(price.tax_behavior, 'exclusive');
    const session = fake.calls.find((c) => c.path === '/checkout/sessions')!.params;
    assert.equal(session.subscription_data.trial_end, undefined, 'plus d\'essai : premier prélèvement immédiat');
    assert.equal(session.subscription_data.default_tax_rates.length, 1, 'TVA appliquée');
    // 2. Retour de la page de paiement : abonnement actif immédiatement.
    assert.equal((await call('POST', '/api/org/billing/confirm', { session_id: 'cs_test_0123456789' })).data.ok, true);
    let b = (await call('GET', '/api/org/billing')).data;
    assert.equal(b.sub_status, 'active'); assert.equal(b.plan, 'equipe'); assert.equal(b.paiement, 'stripe'); assert.equal(b.can_manage_payment, true);
    // 3. Webhooks : signature obligatoire, facture enregistrée une seule fois avec son PDF Stripe.
    assert.equal((await webhook({ id: 'evt_x', type: 'invoice.paid' }, 't=1,v1=faux')).status, 400, 'signature invalide refusée');
    const paid = { id: 'evt_1', type: 'invoice.paid', data: { object: { id: 'in_1', number: 'CAPJ-0001', customer: 'cus_test', subscription: 'sub_1', total: 3480, subtotal: 2900, invoice_pdf: 'https://pay.stripe.test/in_1.pdf' } } };
    assert.equal((await webhook(paid)).status, 200);
    assert.equal((await webhook(paid)).status, 200, 'événement rejoué : ignoré');
    b = (await call('GET', '/api/org/billing')).data;
    assert.equal(b.invoices.length, 1); assert.equal(b.invoices[0].amount_ht, 29); assert.equal(b.invoices[0].number, 'CAPJ-0001');
    assert.equal((await call('GET', `/api/org/invoices/${b.invoices[0].id}`)).headers.get('location'), 'https://pay.stripe.test/in_1.pdf');
    // 4. Échec de paiement : un e-mail aux admins.
    assert.equal((await webhook({ id: 'evt_2', type: 'invoice.payment_failed', data: { object: { id: 'in_2', customer: 'cus_test', attempt_count: 1, amount_due: 3480 } } })).status, 200);
    assert.match((await lastMail('ines@stripe.test')).subject, /paiement de l'abonnement .* n'est pas passé/);
    // 5. Résiliation transmise à Stripe, puis portail client.
    assert.equal((await call('POST', '/api/org/billing/cancel')).status, 200);
    assert.equal(fake.subs.sub_1.cancel_at_period_end, true);
    assert.equal((await call('GET', '/api/org/billing')).data.cancel_at_period_end, true);
    assert.equal((await call('POST', '/api/org/billing/portal')).data.url, 'https://billing.stripe.test/p/1');
    // 6. Fin de l'abonnement annoncée par Stripe : retour à l'offre Gratuit.
    Object.assign(fake.subs.sub_1, { status: 'canceled', ended_at: Math.floor(Date.now() / 1000) });
    assert.equal((await webhook({ id: 'evt_3', type: 'customer.subscription.deleted', data: { object: { id: 'sub_1' } } })).status, 200);
    b = (await call('GET', '/api/org/billing')).data;
    assert.equal(b.sub_status, 'free'); assert.equal(b.plan, 'demarrage'); assert.equal(b.read_only, false);
  } finally { await new Promise<void>((r) => app2.server.close(() => r())); }
});

test('Logo : recherche sur le site (candidats, contrôle du type, adresses internes refusées)', async () => {
  const { findLogos, isPublicAddress, logoCandidates, imageType } = await import('../server/logo.ts');
  // Adresses internes refusées
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.10', '172.20.0.5', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1', '100.64.0.1']) assert.equal(isPublicAddress(ip), false, ip);
  assert.equal(isPublicAddress('93.184.216.34'), true);
  // Candidats dans l'ordre (logo de la page, icône SVG, icône Apple, image de partage), adresses relatives résolues
  const html = `<html><head><link rel="apple-touch-icon" href="/apple.png"><link rel="icon" type="image/svg+xml" href="/icon.svg">
    <meta property="og:image" content="https://cdn.exemple.fr/partage.jpg"></head><body><img class="site-logo" src="img/logo.png" alt="Exemple"></body></html>`;
  assert.deepEqual(logoCandidates(html, 'https://exemple.fr/accueil').map((c) => c.url),
    ['https://exemple.fr/img/logo.png', 'https://exemple.fr/apple.png', 'https://exemple.fr/icon.svg', 'https://cdn.exemple.fr/partage.jpg']);
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  assert.equal(imageType(png), 'image/png');
  assert.equal(imageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), 'image/svg+xml');
  assert.equal(imageType(Buffer.from('<html>pas une image</html>')), null);
  // Site simulé : la page HTML (déguisée) n'est pas retenue, le PNG et le SVG le sont
  const site: Record<string, Buffer> = {
    'https://exemple.fr': Buffer.from(html), 'https://exemple.fr/img/logo.png': png,
    'https://exemple.fr/apple.png': Buffer.from('<html>404</html>'), 'https://exemple.fr/icon.svg': Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
  };
  const get = async (url: string) => {
    const body = site[url.replace(/\/$/, '')];
    if (!body) throw new Error('introuvable');
    return { status: 200, contentType: '', body, url };
  };
  const logos = await findLogos('exemple.fr', get);
  assert.deepEqual(logos.map((l) => l.logo.slice(0, 22)), ['data:image/png;base64,', 'data:image/svg+xml;bas']);
  // Route : réservée aux admins, adresse interne refusée
  assert.equal((await collab.call('POST', '/api/org/logo/lookup', { url: 'https://exemple.fr' })).status, 403);
  const r = await admin.call('POST', '/api/org/logo/lookup', { url: 'http://127.0.0.1:3000' });
  assert.equal(r.status, 422); assert.match(r.data.error, /non autorisée/);
});

// ---------- Connecteur MCP (Claude, ChatGPT) ----------
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';
const VERIFIER = 'v'.repeat(43);
const form = (path: string, fields: Record<string, string>) => fetch(base + path, { method: 'POST', body: new URLSearchParams(fields) })
  .then(async (r) => ({ status: r.status, data: await r.json() as Json }));
async function register(redirect = CALLBACK): Promise<string> {
  const r = await fetch(`${base}/api/oauth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'Claude', redirect_uris: [redirect] }) });
  assert.equal(r.status, 201);
  return (await r.json() as Json).client_id;
}
async function authRequest(clientId: string, redirect = CALLBACK) {
  const { createHash } = await import('node:crypto');
  return { client_id: clientId, redirect_uri: redirect, response_type: 'code', state: 'abc', code_challenge_method: 'S256', code_challenge: createHash('sha256').update(VERIFIER).digest('base64url') };
}
async function connect(c: Client, callback = CALLBACK): Promise<{ access: string; refresh: string; clientId: string; code: string }> {
  const clientId = await register(callback);
  const r = await c.call('POST', '/api/oauth/authorize', { ...await authRequest(clientId, callback), accept: true });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const back = new URL(r.data.redirect);
  assert.equal(back.origin + back.pathname, callback);
  assert.equal(back.searchParams.get('state'), 'abc');
  const code = back.searchParams.get('code')!;
  const t = await form('/api/oauth/token', { grant_type: 'authorization_code', code, client_id: clientId, redirect_uri: callback, code_verifier: VERIFIER });
  assert.equal(t.status, 200, JSON.stringify(t.data));
  return { access: t.data.access_token, refresh: t.data.refresh_token, clientId, code };
}
async function rpc(token: string, method: string, params?: unknown, headers: Record<string, string> = {}): Promise<Response> {
  const r = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...headers }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  return { status: r.status, data: await r.json(), headers: r.headers };
}
// Appelle un outil : renvoie son résultat, ou le message d'erreur dans « erreur ».
async function tool(token: string, name: string, args: unknown = {}): Promise<Json> {
  const { result } = (await rpc(token, 'tools/call', { name, arguments: args })).data;
  return result.isError ? { erreur: result.content[0].text } : JSON.parse(result.content[0].text);
}

test('Connecteur Claude : découverte, autorisation, jetons à usage unique, révocation', async () => {
  const none = await rpc('inconnu', 'tools/list');
  assert.equal(none.status, 401);
  const metaUrl = none.headers.get('www-authenticate')!.match(/resource_metadata="([^"]+)"/)![1];
  const meta = await (await fetch(base + new URL(metaUrl).pathname)).json() as Json;
  assert.ok(meta.resource.endsWith('/mcp'));
  const as = await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json() as Json;
  assert.equal(as.issuer, meta.authorization_servers[0]);
  assert.equal((await fetch(`${base}/mcp`)).status, 405);
  // Le cookie de session ne donne pas accès au connecteur, et le jeton du connecteur ne donne pas accès à l'API.
  assert.equal((await admin.call('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status, 401);

  // Applications autres que Claude et ChatGPT refusées, y compris avec un identifiant fabriqué à la main.
  const evil = 'https://pirate.example/retour';
  const reg = await fetch(`${base}/api/oauth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ redirect_uris: [evil] }) });
  assert.equal(reg.status, 400);
  const forged = Buffer.from(JSON.stringify(['Claude', [evil]])).toString('base64url');
  assert.equal((await admin.call('POST', '/api/oauth/authorize', { ...await authRequest(forged, evil), accept: true })).status, 400);
  const id = await register();
  assert.equal((await admin.call('POST', '/api/oauth/authorize', { ...await authRequest(id, 'http://localhost:9/callback'), accept: true })).status, 400, 'adresse de retour non enregistrée');
  assert.equal((await client().call('POST', '/api/oauth/authorize', { ...await authRequest(id), accept: true })).status, 401, 'connexion à CapJ requise');
  // Claude Code : port variable sur l'ordinateur de l'utilisateur.
  const local = await register('http://localhost/callback');
  const info = await admin.call('GET', `/api/oauth/request?${new URLSearchParams(await authRequest(local, 'http://localhost:3118/callback'))}`);
  assert.equal(info.data.redirect_host, 'localhost:3118'); assert.equal(info.data.local, true);
  const refused = await admin.call('POST', '/api/oauth/authorize', { ...await authRequest(id), accept: false });
  assert.equal(new URL(refused.data.redirect).searchParams.get('error'), 'access_denied');

  // Mauvais code_verifier : refusé, et le code est consommé.
  const a = await admin.call('POST', '/api/oauth/authorize', { ...await authRequest(id), accept: true });
  const code = new URL(a.data.redirect).searchParams.get('code')!;
  const exchange = { grant_type: 'authorization_code', code, client_id: id, redirect_uri: CALLBACK };
  assert.equal((await form('/api/oauth/token', { ...exchange, code_verifier: 'x'.repeat(43) })).data.error, 'invalid_grant');
  assert.equal((await form('/api/oauth/token', { ...exchange, code_verifier: VERIFIER })).data.error, 'invalid_grant');

  const k = await connect(admin);
  assert.equal((await form('/api/oauth/token', { ...exchange, code: k.code, client_id: k.clientId, code_verifier: VERIFIER })).data.error, 'invalid_grant', 'code à usage unique');
  assert.equal((await rpc(k.access, 'tools/list')).status, 200);
  assert.equal((await client().call('GET', '/api/projects', undefined, { Authorization: `Bearer ${k.access}` })).status, 401);
  // Renouvellement : l'ancien jeton ne vaut plus rien ; s'il ressert, la connexion est coupée.
  const refresh = (t: string) => form('/api/oauth/token', { grant_type: 'refresh_token', refresh_token: t, client_id: k.clientId });
  const n = (await refresh(k.refresh)).data;
  assert.equal((await rpc(k.access, 'tools/list')).status, 401);
  assert.equal((await rpc(n.access_token, 'tools/list')).status, 200);
  assert.equal((await refresh(k.refresh)).data.error, 'invalid_grant');
  assert.equal((await rpc(n.access_token, 'tools/list')).status, 401);

  // Révocation depuis le profil, par le propriétaire seulement.
  const k2 = await connect(admin);
  const mine = (await admin.call('GET', '/api/connectors')).data.connectors;
  assert.equal(mine.length, 1);
  assert.equal((await collab.call('DELETE', `/api/connectors/${mine[0].id}`)).status, 404);
  assert.equal((await admin.call('DELETE', `/api/connectors/${mine[0].id}`)).status, 200);
  assert.equal((await rpc(k2.access, 'tools/list')).status, 401);
});

test('Connecteur ChatGPT : adresses de retour, autorisation et outils', async () => {
  for (const callback of ['https://chatgpt.com/connector_platform_oauth_redirect', 'https://chatgpt.com/connector/oauth/aB3_x-9']) {
    const info = await admin.call('GET', `/api/oauth/request?${new URLSearchParams(await authRequest(await register(callback), callback))}`);
    assert.equal(info.data.assistant, 'ChatGPT', 'reconnu par son adresse de retour, quel que soit le nom déclaré');
    assert.equal(info.data.redirect_host, 'chatgpt.com'); assert.equal(info.data.local, false);
    const { access } = await connect(admin, callback);
    assert.equal((await rpc(access, 'tools/list', {}, { Origin: 'https://chatgpt.com' })).status, 200);
    assert.ok(Array.isArray((await tool(access, 'lister_projets')).projets));
  }
  // Adresses qui ressemblent à celles de ChatGPT : refusées.
  for (const uri of ['https://chatgpt.com.pirate.example/connector/oauth/a', 'http://chatgpt.com/connector/oauth/a', 'https://chatgpt.com/connector/oauth/a/../../b', 'https://chatgpt.com/connector/oauth/a?x=1', 'https://chatgpt.com/g/autre']) {
    const r = await fetch(`${base}/api/oauth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ redirect_uris: [uri] }) });
    assert.equal(r.status, 400, uri);
  }
  for (const { id } of (await admin.call('GET', '/api/connectors')).data.connectors) await admin.call('DELETE', `/api/connectors/${id}`);
});

test('Connecteur Claude : gérer les tickets avec les droits de l\'utilisateur', async () => {
  const { access } = await connect(admin);
  const init = await rpc(access, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
  assert.equal(init.data.result.protocolVersion, '2025-06-18');
  assert.equal((await rpc(access, 'tools/list', {}, { 'MCP-Protocol-Version': '1999-01-01' })).status, 400);
  assert.equal((await rpc(access, 'tools/list', {}, { Origin: 'https://pirate.example' })).status, 403);
  assert.equal((await rpc(access, 'inconnue')).data.error.code, -32601);
  assert.equal((await rpc(access, 'tools/list')).data.result.tools.length, 8);

  const pid = (await admin.call('POST', '/api/projects', { name: 'Projet Claude', target_date: '2027-06-30', template: 'logiciel' })).data.id;
  assert.ok((await tool(access, 'lister_projets')).projets.some((p: Json) => p.id === pid && p.organisation));
  const p = await tool(access, 'consulter_projet', { projet_id: pid });
  assert.deepEqual(p.colonnes.map((c: Json) => c.nom), ['À faire', 'En cours', 'À tester', 'Fait']);

  // Une valeur inconnue n'importe où dans la liste : rien n'est créé, et les valeurs possibles sont indiquées.
  const bad = await tool(access, 'creer_tickets', { projet_id: pid, tickets: [{ titre: 'Un' }, { titre: 'Deux', colonne: 'Nulle part' }] });
  assert.match(bad.erreur, /n° 2.*Nulle part.*En cours/);
  assert.equal((await tool(access, 'chercher_tickets', { projet_id: pid })).total, 0);
  assert.match((await tool(access, 'chercher_tickets', { projet_id: pid, statut: 'x' })).erreur, /Paramètre inconnu : statut/);

  const made = await tool(access, 'creer_tickets', { projet_id: pid, tickets: [
    { titre: 'Écran de connexion', description: 'Ligne 1 <3\n\nLigne 2', responsable: 'moi', taille: 'M' }, { titre: 'Export PDF', cap: null }] });
  assert.equal(made.crees.length, 2);
  const [t1, t2] = made.crees.map((t: Json) => t.id);
  const read = await tool(access, 'lire_ticket', { ticket_id: t1 });
  assert.equal(read.description, '<p>Ligne 1 &lt;3</p><p>Ligne 2</p>');
  assert.equal(read.responsable, 'Zahir'); assert.equal(read.cap, 'Cap 1'); assert.equal(read.colonne, 'À faire');
  assert.deepEqual((await tool(access, 'chercher_tickets', { projet_id: pid, cap: 'réserve' })).tickets.map((t: Json) => t.id), [t2]);
  assert.deepEqual((await tool(access, 'chercher_tickets', { projet_id: pid, texte: 'ecran', responsable: 'moi' })).tickets.map((t: Json) => t.id), [t1]);

  // Déplacement : date « Fait », historique au nom de l'utilisateur ; les champs non donnés ne changent pas.
  const moved = await tool(access, 'modifier_ticket', { ticket_id: t1, colonne: 'fait', responsable: null });
  assert.equal(moved.ticket.colonne, 'Fait'); assert.ok(moved.ticket.termine_le); assert.equal(moved.ticket.responsable, null); assert.equal(moved.ticket.taille, 'M');
  assert.equal((await tool(access, 'chercher_tickets', { projet_id: pid, termine: false })).total, 1);
  assert.ok((await tool(access, 'commenter_ticket', { ticket_id: t1, texte: 'Fait par Claude' })).commentaire_id);
  const after = await tool(access, 'lire_ticket', { ticket_id: t1 });
  assert.equal(after.commentaires[0].texte, 'Fait par Claude'); assert.equal(after.commentaires[0].auteur, 'Zahir');
  assert.ok(after.historique.some((h: Json) => h.champ === 'colonne' && h.apres === 'Fait' && h.par === 'Zahir'));

  // Droits : un collaborateur ne supprime pas le ticket d'un autre ; une autre organisation ne voit rien.
  const other = await connect(collab);
  assert.match((await tool(other.access, 'supprimer_ticket', { ticket_id: t1 })).erreur, /que vous avez créés/);
  const stranger = await connect(await signupVerified('Inconnu', 'inconnu-mcp@ailleurs.fr'));
  assert.deepEqual((await tool(stranger.access, 'lister_projets')).projets, []);
  for (const [name, args] of [['consulter_projet', { projet_id: pid }], ['lire_ticket', { ticket_id: t1 }], ['modifier_ticket', { ticket_id: t1, titre: 'Volé' }], ['commenter_ticket', { ticket_id: t1, texte: 'x' }], ['supprimer_ticket', { ticket_id: t1 }]] as const) {
    assert.match((await tool(stranger.access, name, args)).erreur, /introuvable/, name);
  }
  assert.equal((await tool(access, 'supprimer_ticket', { ticket_id: t2 })).supprime, t2);
  assert.match((await tool(access, 'lire_ticket', { ticket_id: t2 })).erreur, /supprimé/);
});

test('Pages publiques : HTML préparé, écrans de l\'application non indexés, adresses inconnues en 404', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capj-pages-'));
  fs.mkdirSync(path.join(dir, 'pages'));
  fs.writeFileSync(path.join(dir, 'index.html'), 'application');
  fs.writeFileSync(path.join(dir, 'pages', 'index.html'), 'vitrine');
  fs.writeFileSync(path.join(dir, 'pages', 'tarifs.html'), 'tarifs');
  const site = createApp({ databaseUrl: process.env.DATABASE_URL_TEST, dev: true, quiet: true, mailer: null, publicDir: dir });
  await new Promise<void>((r) => site.server.listen(0, r));
  const get = async (p: string, cookie = '') => {
    const r = await fetch(`http://localhost:${(site.server.address() as AddressInfo).port}${p}`, { redirect: 'manual', headers: { cookie } });
    return { status: r.status, text: await r.text(), noindex: r.headers.get('x-robots-tag') === 'noindex', location: r.headers.get('location') };
  };
  try {
    assert.deepEqual(await get('/'), { status: 200, text: 'vitrine', noindex: false, location: null });
    assert.deepEqual(await get('/tarifs'), { status: 200, text: 'tarifs', noindex: false, location: null });
    // Personne connectée : l'application, sans passer par la vitrine.
    assert.deepEqual(await get('/', 'sid=abc'), { status: 200, text: 'application', noindex: true, location: null });
    for (const p of ['/connexion', '/projets/4', '/projets/4/pilotage', '/invitation?token=x']) assert.deepEqual(await get(p), { status: 200, text: 'application', noindex: true, location: null }, p);
    for (const p of ['/nimporte-quoi', '/pages/tarifs', '/pages']) assert.deepEqual(await get(p), { status: 404, text: 'application', noindex: true, location: null }, p);
    assert.equal((await get('/pages/tarifs.html')).noindex, true);
    const barre = await get('/tarifs/?a=1');
    assert.deepEqual([barre.status, barre.location], [301, '/tarifs?a=1']);
    const deplacee = await get('/logiciel-gestion-projet-pme?a=1');
    assert.deepEqual([deplacee.status, deplacee.location], [301, '/logiciel-gestion-projet?a=1']);
    assert.notEqual((await get('//exemple.fr/')).status, 301);
  } finally {
    await new Promise<void>((r) => { site.server.closeAllConnections(); site.server.close(() => r()); });
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Supervision : accès réservé, compteurs anonymes, entonnoir, retour, erreurs regroupées et alertes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capj-supervision-'));
  fs.mkdirSync(path.join(dir, 'pages'));
  fs.writeFileSync(path.join(dir, 'index.html'), 'application');
  fs.writeFileSync(path.join(dir, 'pages', 'tarifs.html'), 'tarifs');
  let decalage = 0;
  const courriels: { to: string; subject: string; text: string }[] = [];
  const mailer = { from: 'x', port: 465, verify: async () => true, send: async (m: { to: string; subject: string; text: string }) => { courriels.push(m); } };
  const ouvrir = (opts: Json = {}) => createApp({ databaseUrl: process.env.DATABASE_URL_TEST, dev: true, quiet: true, mailer, publicDir: dir, now: () => Date.now() + decalage, supervision: ['equipe@capj.test'], mesureEcrans: true, ...opts });
  const site = ouvrir();
  await new Promise<void>((r) => site.server.listen(0, r));
  const principal = base, journal = console.error;
  const { db } = site;
  try {
    // Comptes créés sur l'application principale (boîte de dév.), consultés sur celle-ci : même base.
    const equipe = await signupVerified('Équipe', 'equipe@capj.test');
    const cliente = await signupVerified('Cliente', 'cliente@capj.test');
    await cliente.call('POST', '/api/orgs', { name: 'Cliente SARL' }); // admin de son organisation, pas de CapJ
    base = `http://localhost:${(site.server.address() as AddressInfo).port}`;
    assert.equal((await client().call('GET', '/api/supervision')).status, 401);
    assert.equal((await cliente.call('GET', '/api/supervision')).status, 404);
    assert.equal((await cliente.call('POST', '/api/supervision/erreurs/1/regler')).status, 404);
    assert.equal((await cliente.call('GET', '/api/me')).data.proprietaire, false);
    assert.equal((await equipe.call('GET', '/api/me')).data.proprietaire, true);
    await db.run("UPDATE users SET email_verified = 0 WHERE email = 'equipe@capj.test'");
    assert.equal((await equipe.call('GET', '/api/supervision')).status, 404, 'adresse non confirmée');
    await db.run("UPDATE users SET email_verified = 1 WHERE email = 'equipe@capj.test'");
    for (const t of ['usage_ecrans', 'usage_visites', 'usage_passages', 'usage_actions', 'usage_retour', 'erreurs']) await db.run(`DELETE FROM ${t}`);

    // Écrans : adresse généralisée ; équipe, robots et adresses inconnues non comptés.
    const mobile = { 'user-agent': 'Mozilla/5.0 (iPhone) Mobile' };
    const visiteur = client();
    await visiteur.call('POST', '/api/mesure', { chemin: '/tarifs', entree: true, source: 'www.google.com' }, mobile);
    await visiteur.call('POST', '/api/mesure', { chemin: '/tarifs', secondes: 40 }, mobile);
    await visiteur.call('POST', '/api/mesure', { chemin: '/secret-marie' });
    await visiteur.call('POST', '/api/mesure', { chemin: '/tarifs' }, { 'user-agent': 'Googlebot' });
    await cliente.call('POST', '/api/mesure', { chemin: '/projets/123/pilotage' });
    await equipe.call('POST', '/api/mesure', { chemin: '/equipe' });
    assert.deepEqual((await db.all('SELECT ecran, connecte, appareil, vues, secondes FROM usage_ecrans ORDER BY ecran')).map((l) => ({ ...l })), [
      { ecran: '/projets/:id/pilotage', connecte: 1, appareil: 'ordinateur', vues: 1, secondes: 0 },
      { ecran: '/tarifs', connecte: 0, appareil: 'mobile', vues: 1, secondes: 40 },
    ]);

    // Parcours : paires d'écrans par rang ; adresses généralisées ; un rechargement (ni arrivée ni précédent) n'ajoute rien.
    await visiteur.call('POST', '/api/mesure', { chemin: '/connexion', precedent: '/tarifs', etape: 2 }, mobile);
    await cliente.call('POST', '/api/mesure', { chemin: '/projets/9/pilotage', precedent: '/', etape: 0 });
    await visiteur.call('POST', '/api/mesure', { chemin: '/secret-marie', precedent: '/connexion', etape: 3 }, mobile);
    assert.deepEqual((await db.all('SELECT etape, de, vers, n FROM usage_passages ORDER BY etape, de')).map((l) => ({ ...l })), [
      { etape: 0, de: '/projets', vers: '/projets/:id/pilotage', n: 1 },
      { etape: 1, de: '', vers: '/tarifs', n: 1 },
      { etape: 2, de: '/tarifs', vers: '/connexion', n: 1 },
      { etape: 3, de: '/connexion', vers: 'autre', n: 1 },
    ]);
    const parcours = (await equipe.call('GET', '/api/supervision?jours=7')).data;
    assert.equal(parcours.parcours.passages.length, 3, 'rang inconnu absent du graphique');
    assert.deepEqual(Object.fromEntries(parcours.ecrans.map((e: Json) => [e.ecran, [e.entrees, e.arrets]])), { '/tarifs': [1, 0], '/connexion': [1, 0], '/projets/:id/pilotage': [1, 1] });

    // Actions et entonnoir.
    const projet = (await cliente.call('POST', '/api/projects', { name: 'P', start_date: D.todayIso(), target_date: D.addDays(D.todayIso(), 30) })).data.id;
    assert.equal((await cliente.call('POST', `/api/projects/${projet}/tickets`, { titles: ['a', 'b', 'c'] })).status, 200);
    assert.equal((await cliente.call('POST', `/api/projects/${projet}/tickets`, { titles: [''] })).status, 400);

    // Retour : une fois par compte et par semaine, puis de nouveau la semaine suivante.
    await db.run("UPDATE users SET derniere_activite = NULL WHERE email = 'cliente@capj.test'");
    await cliente.call('GET', '/api/me'); await cliente.call('GET', '/api/me');
    decalage = 7 * 86400000; await cliente.call('GET', '/api/me'); await new Promise((r) => setTimeout(r, 100));
    let b = (await equipe.call('GET', '/api/supervision?jours=30')).data;
    assert.deepEqual(b.actions, [{ nom: 'Ticket créé', n: 3 }, { nom: 'Projet créé', n: 1 }]);
    assert.ok(b.entonnoir.every((e: Json, i: number) => !i || e.n <= b.entonnoir[i - 1].n), 'entonnoir décroissant');
    assert.ok(b.entonnoir[4].n >= 1);
    const lundiCourant = (await db.one("SELECT date_trunc('week', now() AT TIME ZONE 'Europe/Paris')::date l"))!.l;
    assert.deepEqual(b.retour.find((r: Json) => r.cohorte === lundiCourant).semaines.slice(0, 3), [1, 1, null]);
    assert.deepEqual(b.sources, [{ nom: 'google.com', n: 1 }]);
    assert.equal(b.par_jour.length, 30);

    // Erreurs du navigateur : regroupées, masquées, une seule alerte ; réglée puis revenue : nouvelle alerte.
    courriels.length = 0;
    const panne = (n: number) => visiteur.call('POST', '/api/mesure/erreur', { type: 'Error', message: `Échec ${n} pour "Marie Dupont" marie@exemple.fr`, pile: `Error: Marie Dupont\n    at f (https://capj.fr/assets/index-AbCd1234.js?t=SECRET:1:${n})`, chemin: '/invitation' });
    await panne(1); await panne(2);
    b = (await equipe.call('GET', '/api/supervision')).data;
    assert.equal(b.erreurs.length, 1);
    assert.equal(b.erreurs[0].n, 2);
    assert.doesNotMatch(JSON.stringify(b.erreurs) + JSON.stringify(courriels), /Marie|marie@|SECRET/);
    assert.deepEqual(courriels.map((m) => m.to), ['equipe@capj.test']);
    assert.equal((await equipe.call('POST', `/api/supervision/erreurs/${b.erreurs[0].id}/regler`)).status, 200);
    assert.equal((await equipe.call('GET', '/api/supervision')).data.erreurs.length, 0);
    await panne(3);
    assert.equal(courriels.length, 2);

    // Console : réglages réservés aux propriétaires, appliqués tout de suite, sans jamais montrer une clé.
    const reglages = '/api/console/reglages';
    assert.equal((await client().call('GET', reglages)).status, 401);
    assert.equal((await cliente.call('GET', reglages)).status, 404);
    assert.equal((await cliente.call('PATCH', reglages, { alertes: ['cliente@capj.test'] })).status, 404);
    for (const faux of [{ alertes: ['pas-une-adresse'] }, { alertes: 'a@b.fr' }, { max_upload_mo: 0 }, { max_upload_mo: 51 }, { mesure_ecrans: 'non' }]) assert.equal((await equipe.call('PATCH', reglages, faux)).status, 400);
    const cles = { STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY, SMTP_PASS: process.env.SMTP_PASS };
    process.env.STRIPE_SECRET_KEY = 'sk_live_TRESSECRET'; process.env.SMTP_PASS = 'TRESSECRET';
    try {
      const vue = (await equipe.call('GET', reglages)).data;
      assert.deepEqual(vue.reglages.alertes, []);
      assert.equal(vue.etat.find((e: Json) => e.nom === 'Clé Stripe').valeur, 'Enregistrée (paiements réels)');
      assert.doesNotMatch(JSON.stringify(vue), /TRESSECRET/);
    } finally { for (const [k, v] of Object.entries(cles)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    courriels.length = 0;
    const enregistre = (await equipe.call('PATCH', reglages, { alertes: [' Astreinte@capj.test ', 'astreinte@capj.test'], max_upload_mo: 1, mesure_ecrans: false })).data;
    assert.deepEqual(enregistre.reglages, { alertes: ['astreinte@capj.test'], max_upload_mo: 1, mesure_ecrans: false });
    assert.equal(enregistre.modification.par, 'Équipe');
    assert.deepEqual((await equipe.call('POST', '/api/supervision/alerte-test')).data.emails, ['astreinte@capj.test']);
    assert.deepEqual(courriels.map((m) => m.to), ['astreinte@capj.test']);
    const vues = (await db.one('SELECT SUM(vues) n FROM usage_ecrans'))!.n;
    await visiteur.call('POST', '/api/mesure', { chemin: '/tarifs' });
    assert.equal((await db.one('SELECT SUM(vues) n FROM usage_ecrans'))!.n, vues, 'mesure coupée depuis la console');
    const ticket = (await db.one('SELECT id FROM tickets WHERE project_id = ? LIMIT 1', projet))!.id;
    assert.equal((await cliente.call('GET', `/api/tickets/${ticket}/attachments`)).data.max_bytes, 1024 * 1024);
    const envoi = await fetch(`${base}/api/tickets/${ticket}/attachments`, { method: 'POST', headers: { 'X-Requested-With': 'capj', cookie: cliente.cookie }, body: Buffer.alloc(1024 * 1024 + 1) });
    assert.equal(envoi.status, 413);
    const ancienne = await fetch(`${base}/supervision`, { redirect: 'manual' });
    assert.deepEqual([ancienne.status, ancienne.headers.get('location')], [301, '/console/supervision']);
    assert.equal((await fetch(`${base}/console/reglages`)).status, 200);
    await db.run('DELETE FROM reglages_console');
    for (const liste of ['organisations', 'comptes', 'vue']) assert.equal((await cliente.call('GET', `/api/console/${liste}`)).status, 404);
    const orgs = (await equipe.call('GET', '/api/console/organisations')).data;
    const { nom, offre, membres, projets, tickets, admins } = orgs.organisations.find((o: Json) => o.nom === 'Cliente SARL');
    assert.deepEqual([nom, offre, membres, projets, tickets, admins], ['Cliente SARL', 'Gratuit', 1, 1, 3, 'cliente@capj.test']);
    const vue = (await equipe.call('GET', '/api/console/vue?jours=7')).data;
    assert.equal(vue.tickets.par_jour.length, 7);
    assert.equal(vue.tickets.total, vue.tickets.par_jour.reduce((s: number, j: Json) => s + j.n, 0));
    assert.equal(vue.totaux.orgs, orgs.total);
    assert.ok(vue.comptes.total + vue.comptes.precedent > 0);
    const payantes = (await db.all<{ plan: 'equipe'; billing_cycle: 'annuel' | 'mensuel' }>("SELECT plan, billing_cycle FROM orgs WHERE sub_status = 'active' AND plan <> 'demarrage'"));
    assert.equal(vue.revenu.offres, payantes.length);
    assert.equal(vue.revenu.mensuel, Math.round(payantes.reduce((s, o) => s + D.planPrice(o.plan, o.billing_cycle) / (o.billing_cycle === 'annuel' ? 12 : 1), 0)));
    assert.ok(vue.recents.every((r: Json, i: number) => !i || r.le <= vue.recents[i - 1].le));
    assert.doesNotMatch(JSON.stringify(vue), /equipe@capj\.test/, 'comptes propriétaires exclus');
    const comptes = (await equipe.call('GET', '/api/console/comptes')).data;
    assert.equal(comptes.comptes.find((c: Json) => c.email === 'cliente@capj.test').organisations, 'Cliente SARL');
    assert.doesNotMatch(JSON.stringify([orgs, comptes]), /password|token/);

    // Mesure des écrans coupée : rien n'est enregistré.
    const coupe = ouvrir({ mesureEcrans: false });
    await new Promise<void>((r) => coupe.server.listen(0, r));
    const avant = (await db.one('SELECT SUM(vues) n FROM usage_ecrans'))!.n;
    base = `http://localhost:${(coupe.server.address() as AddressInfo).port}`;
    assert.equal((await visiteur.call('POST', '/api/mesure', { chemin: '/tarifs' })).status, 200);
    assert.equal((await db.one('SELECT SUM(vues) n FROM usage_ecrans'))!.n, avant);

    // Base injoignable : réponse 500 et une seule alerte, sans passer par la base.
    console.error = () => {};
    courriels.length = 0;
    await coupe.db.close();
    assert.equal((await visiteur.call('GET', '/api/invitations/jeton-secret')).status, 500);
    assert.equal((await visiteur.call('GET', '/api/invitations/jeton-secret')).status, 500);
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(courriels.map((m) => m.subject), ['CapJ : base de données injoignable']);
    assert.match(courriels[0].text, /GET \/api\/invitations\/:token/);
    assert.doesNotMatch(courriels[0].text, /jeton-secret/);
    await new Promise<void>((r) => { coupe.server.closeAllConnections(); coupe.server.close(() => r()); });
  } finally {
    base = principal;
    console.error = journal;
    await new Promise<void>((r) => { site.server.closeAllConnections(); site.server.close(() => r()); });
    fs.rmSync(dir, { recursive: true, force: true });
  }
  assert.equal(masquer('TypeError', "Cannot read properties of undefined (reading 'id')"), "Cannot read properties of undefined (reading 'id')");
  assert.equal(nettoyerPile(`Error: secret\n    at f (file://${path.join(import.meta.dirname, '..')}/server/app.ts:1:2)`), 'at f (server/app.ts:1:2)');
});
