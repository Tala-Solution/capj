// CapJ – interface (JavaScript natif, sans framework ni étape de build).
// Toutes les données affichées passent par textContent (pas d'innerHTML) : pas d'injection de code.
'use strict';

// ===================================================================
// Outils
// ===================================================================
async function api(method, url, body) {
  const res = await fetch(url, {
    method, credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'capj' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || 'Erreur'); e.status = res.status; e.code = data.code; throw e; }
  return data;
}

// h('div', {class: 'x', onclick: fn}, 'texte', enfant…)
function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'value') el.value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of children.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : String(c));
  // Bouton d'action (style du site TALA) : flèche dont le chevron s'allonge au survol.
  if ((tag === 'button' || tag === 'a') && /\bprimary\b/.test(attrs?.class || '') && !attrs['data-no-arrow'] && !/^\+/.test(el.textContent.trim())) el.append(arrowIcon());
  return el;
}
function arrowIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('class', 'fleche'); s.setAttribute('aria-hidden', 'true');
  s.setAttribute('width', '15'); s.setAttribute('height', '15'); s.setAttribute('viewBox', '0 0 24 24');
  for (const [cls, d] of [['trait', 'M4 12h14'], ['chevron', 'M12 6l6 6-6 6']]) {
    const p = document.createElementNS(ns, 'path'); p.setAttribute('class', cls); p.setAttribute('d', d); s.append(p);
  }
  return s;
}
// Petit intitulé de section (trait dégradé + majuscules violettes), comme sur tala-solution.com.
const pastille = (text) => h('div', { class: 'pastille' }, text);
const svg = (tag, attrs, ...children) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  for (const c of children.flat()) if (c != null) el.append(c.nodeType ? c : String(c));
  return el;
};
const initials = (name = '?') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
const fmtDate = (s) => s ? new Date(s.length === 10 ? s + 'T12:00:00' : s.replace(' ', 'T') + (s.includes('T') || s.endsWith('Z') ? '' : 'Z')).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const fmtDateTime = (s) => s ? new Date(s.replace(' ', 'T') + (s.includes('T') ? '' : 'Z')).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
const fmtTs = (ms) => new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
const val = (form, name) => form.elements[name]?.value;

function toast(message, { kind = '', action, duration = 5000 } = {}) {
  const box = document.getElementById('toasts');
  const el = h('div', { class: `toast ${kind}` }, h('span', { class: 'spacer' }, message));
  let done = false;
  const close = () => { if (!done) { done = true; el.remove(); } };
  if (action) el.append(h('button', { onclick: () => { close(); action.run(); } }, action.label));
  el.append(h('button', { class: 'ghost', 'aria-label': 'Fermer', onclick: close }, '×'));
  box.append(el);
  setTimeout(close, duration);
}
const showError = (e) => toast(e.message || String(e), { kind: 'err', duration: 7000 });

// Formulaire : soumission avec gestion d'erreur affichée dans le formulaire.
function form(attrs, children, onsubmit) {
  const err = h('div', { class: 'error hidden', role: 'alert' });
  const f = h('form', { ...attrs, novalidate: true }, err, children);
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.classList.add('hidden');
    const btn = f.querySelector('button[type=submit]');
    if (btn) btn.disabled = true;
    try { await onsubmit(f); } catch (ex) { err.textContent = ex.message; err.classList.remove('hidden'); } finally { if (btn) btn.disabled = false; }
  });
  return f;
}
// Vérifie que les deux saisies du mot de passe sont identiques (contrôle côté navigateur).
function checkConfirm(f, name, confirmName) {
  if (val(f, name) !== val(f, confirmName)) {
    f.elements[confirmName].focus();
    throw new Error('Les deux mots de passe ne sont pas identiques.');
  }
}
const field = (label, input, hint) => h('div', { class: 'field' }, h('label', { for: input.id }, label), input, hint ? h('div', { class: 'small muted' }, hint) : null);
let uid = 0; const nid = () => `f${++uid}`;
const input = (name, attrs = {}) => h('input', { id: nid(), name, ...attrs });

function modal(title, body) {
  const d = h('dialog', { 'aria-label': title },
    h('div', { class: 'dhead' }, h('h2', { style: 'margin:0' }, title), h('span', { class: 'spacer' }), h('button', { class: 'icon ghost', 'aria-label': 'Fermer', onclick: () => d.close() }, '✕')),
    h('div', { class: 'dbody' }, body));
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}

// ===================================================================
// État et navigation
// ===================================================================
const state = { me: null, org: null, orgs: [], dev: false };
let cleanup = []; // fonctions à appeler en quittant une page (flux temps réel…)

// Thème clair par défaut (pages publiques comprises) ; l'utilisateur peut choisir sombre ou automatique dans son profil.
function applyTheme() { document.documentElement.dataset.theme = state.me?.theme || 'clair'; }

async function loadMe() {
  const r = await api('GET', '/api/me');
  state.me = r.user; state.org = r.org; state.orgs = r.orgs || []; state.dev = r.dev; state.productAdmin = !!r.is_product_admin;
  applyTheme();
}

function navigate(path, replace = false) {
  if (replace) history.replaceState(null, '', path); else history.pushState(null, '', path);
  route();
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-link]');
  if (a && !e.ctrlKey && !e.metaKey) { e.preventDefault(); navigate(a.getAttribute('href')); }
});
window.addEventListener('popstate', () => route());

const PUBLIC = ['/connexion', '/inscription', '/mot-de-passe-oublie', '/reinitialiser', '/invitation'];

async function route() {
  cleanup.forEach((fn) => fn()); cleanup = [];
  const path = location.pathname;
  const params = new URLSearchParams(location.search);
  const app = document.getElementById('app');
  try {
    await loadMe();
    if (params.get('verified') === '1') { toast('Adresse e-mail confirmée. Merci !'); history.replaceState(null, '', path); }
    if (params.get('verified') === '0') { toast('Lien de confirmation invalide ou déjà utilisé.', { kind: 'err' }); history.replaceState(null, '', path); }
    if (!state.me && !PUBLIC.includes(path)) return navigate('/connexion' + (path !== '/' ? `?suite=${encodeURIComponent(path + location.search)}` : ''), true);
    if (state.me && ['/connexion', '/inscription'].includes(path)) return navigate('/', true);
    if (state.me && !state.org && !['/bienvenue', '/invitation', '/profil'].includes(path) && !path.startsWith('/dev')) return navigate('/bienvenue', true);

    let view;
    let m;
    if (path === '/connexion') view = viewLogin(params);
    else if (path === '/inscription') view = viewSignup(params);
    else if (path === '/mot-de-passe-oublie') view = viewForgot();
    else if (path === '/reinitialiser') view = viewReset(params);
    else if (path === '/invitation') view = await viewInvitation(params);
    else if (path === '/bienvenue') view = viewWelcome();
    else if (path === '/') view = await viewProjects();
    else if ((m = path.match(/^\/projets\/(\d+)(?:\/(\w+))?$/))) view = await viewProject(Number(m[1]), m[2] || 'tableau', params);
    else if (path === '/equipe') view = await viewTeam();
    else if (path === '/abonnement') view = state.org?.role === 'admin' ? await viewBilling()
      : layout(h('div', { class: 'card narrow center stack' }, h('h1', {}, 'Abonnement'), h('p', {}, 'L\'abonnement et la facturation sont gérés par les admins de votre organisation.'), h('a', { href: '/', 'data-link': true }, 'Retour aux projets')));
    else if (path === '/profil') view = viewProfile();
    else if (path === '/corbeille') view = await viewTrash();
    else if (path === '/retours') view = await viewFeedback();
    else if (path === '/dev/mails' && state.dev) view = await viewMails();
    else view = layout(h('div', { class: 'card narrow center' }, h('h1', {}, 'Page introuvable'), h('a', { href: '/', 'data-link': true }, 'Retour aux projets')));
    app.replaceChildren(view);
    const h1 = app.querySelector('h1'); if (h1) document.title = `${h1.textContent} – CapJ`;
  } catch (e) {
    if (e.status === 404 || e.status === 403) app.replaceChildren(layout(h('div', { class: 'card narrow center' }, h('h1', {}, 'Introuvable'), h('p', {}, e.message), h('a', { href: '/', 'data-link': true }, 'Retour aux projets'))));
    else app.replaceChildren(h('main', {}, h('div', { class: 'error' }, e.message)));
  }
}

// ===================================================================
// Mise en page commune
// ===================================================================
function layout(content, active) {
  const isAdmin = state.org?.role === 'admin';
  const link = (href, label, key) => h('a', { href, 'data-link': true, class: active === key ? 'active' : '' }, label);
  const orgSwitch = state.orgs.length > 1
    ? h('select', { 'aria-label': 'Changer d\'organisation', style: 'width:auto', onchange: async (e) => { if (e.target.value === 'new') return navigate('/bienvenue'); await api('POST', `/api/orgs/${e.target.value}/switch`); navigate('/'); } },
      state.orgs.map((o) => h('option', { value: o.id, selected: o.id === state.org?.id }, o.name)), h('option', { value: 'new' }, '+ Nouvelle organisation'))
    : h('span', { class: 'muted small' }, state.org?.name || '');
  const top = h('header', { class: 'topbar' },
    h('a', { class: 'brand', href: '/', 'data-link': true }, h('img', { src: '/logo.svg', alt: '' }), 'CapJ'),
    orgSwitch,
    state.org ? h('nav', { class: 'nav', 'aria-label': 'Navigation principale' },
      link('/', 'Projets', 'projets'), link('/equipe', 'Équipe', 'equipe'), isAdmin ? link('/abonnement', 'Abonnement', 'abonnement') : null,
      isAdmin ? link('/corbeille', 'Corbeille', 'corbeille') : null, state.dev ? link('/dev/mails', 'E-mails (dév.)', 'mails') : null) : null,
    h('span', { class: 'spacer' }),
    h('a', { href: '/retours', 'data-link': true, class: `lien-avis ${active === 'retours' ? 'active' : ''}` }, 'Donner mon avis'),
    h('a', { href: '/profil', 'data-link': true, class: 'row', style: 'text-decoration:none;color:inherit', title: 'Mon profil' }, h('span', { class: 'avatar' }, initials(state.me?.name)), h('span', { class: 'small' }, state.me?.name)),
    h('button', { class: 'ghost small', onclick: async () => { await api('POST', '/api/auth/logout'); navigate('/connexion'); } }, 'Déconnexion'));
  const banners = [];
  if (state.me && !state.me.email_verified) banners.push(h('div', { class: 'notice row' }, 'Confirmez votre adresse e-mail pour créer des projets.', h('button', { class: 'small', onclick: async () => { await api('POST', '/api/auth/resend-verification'); toast('E-mail de confirmation renvoyé.'); } }, 'Renvoyer le lien')));
  if (state.org?.read_only) banners.push(h('div', { class: 'banner-warn row' }, "Votre essai est terminé : l'organisation est en lecture seule. Vos données sont conservées 90 jours.", isAdmin ? h('a', { class: 'btn primary', href: '/abonnement', 'data-link': true }, 'Choisir une offre') : h('span', {}, 'Contactez un admin.')));
  else if (state.org?.sub_status === 'trial') {
    const days = Math.max(0, Math.ceil((state.org.trial_ends_at - Date.now()) / 86400000));
    if (days <= 7 && isAdmin) banners.push(h('div', { class: 'notice row' }, `Essai gratuit : ${days} jour${days > 1 ? 's' : ''} restant${days > 1 ? 's' : ''}.`, h('a', { href: '/abonnement', 'data-link': true }, 'Voir les offres')));
  }
  return h('div', {}, top, h('main', { id: 'main' }, banners.length ? h('div', { class: 'stack', style: 'margin-bottom:14px' }, banners) : null, content));
}

// ===================================================================
// Authentification
// ===================================================================
function authShell(title, ...content) {
  return h('main', { id: 'main', class: 'auth' }, h('div', { class: 'brand' }, h('img', { src: '/logo.svg', alt: '' }), 'CapJ'), h('div', { class: 'card' }, pastille('Gestion de projet'), h('h1', {}, title), content));
}
function afterLogin(params) { navigate(params.get('suite') || '/'); }

function viewLogin(params) {
  return authShell('Connexion',
    form({}, [
      field('E-mail', input('email', { type: 'email', autocomplete: 'email', required: true })),
      field('Mot de passe', input('password', { type: 'password', autocomplete: 'current-password', required: true })),
      h('button', { type: 'submit', class: 'primary', style: 'width:100%;justify-content:center' }, 'Se connecter'),
    ], async (f) => { await api('POST', '/api/auth/login', { email: val(f, 'email'), password: val(f, 'password') }); afterLogin(params); }),
    h('p', { class: 'small center' }, h('a', { href: '/mot-de-passe-oublie', 'data-link': true }, 'Mot de passe oublié ?')),
    h('p', { class: 'small center' }, 'Pas encore de compte ? ', h('a', { href: '/inscription' + location.search, 'data-link': true }, 'Essai gratuit 30 jours')));
}

function viewSignup(params) {
  return authShell('Créer un compte',
    h('p', { class: 'muted' }, 'Une date, un tableau, des décisions notées. Essai gratuit de 30 jours, sans carte bancaire.'),
    form({}, [
      field('Nom', input('name', { autocomplete: 'name', required: true })),
      field('E-mail', input('email', { type: 'email', autocomplete: 'email', value: params.get('email') || '' })),
      field('Mot de passe', input('password', { type: 'password', autocomplete: 'new-password', minlength: 8 }), '8 caractères minimum.'),
      field('Confirmer le mot de passe', input('password_confirm', { type: 'password', autocomplete: 'new-password' })),
      h('p', { class: 'small muted' }, 'En créant un compte, vous acceptez les conditions générales et la politique de confidentialité.'),
      h('button', { type: 'submit', class: 'primary', style: 'width:100%;justify-content:center' }, 'Créer mon compte'),
    ], async (f) => { checkConfirm(f, 'password', 'password_confirm'); await api('POST', '/api/auth/signup', { name: val(f, 'name'), email: val(f, 'email'), password: val(f, 'password') }); afterLogin(params); }),
    h('p', { class: 'small center' }, 'Déjà inscrit ? ', h('a', { href: '/connexion' + location.search, 'data-link': true }, 'Se connecter')));
}

function viewForgot() {
  const done = h('div', { class: 'notice hidden' }, 'Si un compte existe pour cette adresse, un lien valable 1 heure vient d\'être envoyé.');
  return authShell('Mot de passe oublié',
    done,
    form({}, [field('E-mail', input('email', { type: 'email', autocomplete: 'email' })), h('button', { type: 'submit', class: 'primary' }, 'Recevoir un lien')],
      async (f) => { await api('POST', '/api/auth/forgot', { email: val(f, 'email') }); done.classList.remove('hidden'); }),
    h('p', { class: 'small center' }, h('a', { href: '/connexion', 'data-link': true }, 'Retour à la connexion')));
}

function viewReset(params) {
  return authShell('Nouveau mot de passe',
    form({}, [field('Nouveau mot de passe', input('password', { type: 'password', autocomplete: 'new-password' }), '8 caractères minimum.'),
      field('Confirmer le mot de passe', input('password_confirm', { type: 'password', autocomplete: 'new-password' })),
      h('button', { type: 'submit', class: 'primary' }, 'Enregistrer')],
      async (f) => { checkConfirm(f, 'password', 'password_confirm'); await api('POST', '/api/auth/reset', { token: params.get('token'), password: val(f, 'password') }); toast('Mot de passe modifié. Connectez-vous.'); navigate('/connexion'); }));
}

async function viewInvitation(params) {
  const t = params.get('token');
  let inv;
  try { inv = await api('GET', `/api/invitations/${encodeURIComponent(t)}`); }
  catch (e) { return authShell('Invitation', h('div', { class: 'error' }, e.message), h('p', {}, h('a', { href: '/', 'data-link': true }, 'Accueil'))); }
  const suite = `?suite=${encodeURIComponent(location.pathname + location.search)}&email=${encodeURIComponent(inv.email)}`;
  if (!state.me) {
    return authShell(`Rejoindre « ${inv.org_name} »`,
      h('p', {}, `Vous êtes invité(e) comme ${inv.role} avec l'adresse ${inv.email}.`),
      inv.has_account ? h('a', { class: 'btn primary', href: '/connexion' + suite, 'data-link': true }, 'Se connecter pour rejoindre')
        : h('a', { class: 'btn primary', href: '/inscription' + suite, 'data-link': true }, 'Créer mon compte'));
  }
  return authShell(`Rejoindre « ${inv.org_name} »`,
    h('p', {}, `Rôle : ${inv.role}.`),
    state.me.email !== inv.email ? h('div', { class: 'error' }, `Cette invitation est destinée à ${inv.email}, vous êtes connecté(e) avec ${state.me.email}.`) : null,
    form({}, [h('button', { type: 'submit', class: 'primary', disabled: state.me.email !== inv.email }, 'Rejoindre l\'équipe')], async () => {
      await api('POST', `/api/invitations/${encodeURIComponent(t)}/accept`);
      await loadMe();
      // Parcours P2 : arrivée sur le projet, filtré sur « Mes tickets ».
      const { projects } = await api('GET', '/api/projects');
      const first = projects.find((p) => !p.archived);
      navigate(first ? `/projets/${first.id}?mes=1` : '/');
    }));
}

function viewWelcome() {
  return authShell('Bienvenue 👋',
    h('p', { class: 'muted' }, 'Commencez par nommer votre organisation (votre entreprise, association ou collectif).'),
    form({}, [field("Nom de l'organisation", input('name', { placeholder: 'Ex. : TALA' })), h('button', { type: 'submit', class: 'primary' }, 'Continuer')],
      async (f) => { await api('POST', '/api/orgs', { name: val(f, 'name') }); navigate('/?nouveau=1'); }));
}

// ===================================================================
// Projets
// ===================================================================
async function viewProjects() {
  const { projects, templates } = await api('GET', '/api/projects');
  const active = projects.filter((p) => !p.archived), archived = projects.filter((p) => p.archived);
  const card = (p) => h('a', { class: 'card', href: `/projets/${p.id}`, 'data-link': true, style: 'text-decoration:none;color:inherit;display:block' },
    h('div', { class: 'row' }, h('h2', { style: 'margin:0' }, p.name), h('span', { class: 'spacer' }), p.archived ? h('span', { class: 'pill' }, 'Archivé') : null),
    p.description ? h('p', { class: 'muted small' }, p.description) : null,
    h('div', { class: 'row', style: 'margin:10px 0' },
      h('span', { class: 'countdown', style: 'font-size:1.5rem' }, p.days_left >= 0 ? `J-${p.days_left}` : `J+${-p.days_left}`),
      h('span', { class: 'muted small' }, `${p.workdays_left} jours ouvrés · cible ${fmtDate(p.target_date)}`)),
    h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': p.pct, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Avancement' }, h('span', { style: `width:${p.pct}%` })),
    h('div', { class: 'small muted', style: 'margin-top:4px' }, `${p.done} / ${p.total} tickets faits (${p.pct} %)`));
  const ro = state.org.read_only;
  return layout(h('div', {},
    pastille(state.org.name),
    h('div', { class: 'row', style: 'margin-bottom:14px' }, h('h1', { style: 'margin:0' }, 'Projets'), h('span', { class: 'spacer' }),
      ro ? null : h('button', { class: 'primary', onclick: () => newProjectDialog(templates) }, '+ Nouveau projet')),
    active.length ? h('div', { class: 'grid' }, active.map(card))
      : h('div', { class: 'card center stack' }, h('h2', {}, 'Aucun projet pour l\'instant'), h('p', { class: 'muted' }, 'Créez votre premier projet : un nom et une date cible suffisent.'),
        ro ? null : h('div', {}, h('button', { class: 'primary', onclick: () => newProjectDialog(templates) }, 'Créer mon premier projet'))),
    archived.length ? h('details', { class: 'folded' }, h('summary', {}, `Projets archivés (${archived.length})`), h('div', { class: 'grid', style: 'margin-top:10px' }, archived.map(card))) : null), 'projets');
}

function newProjectDialog(templates) {
  if (!state.me.email_verified) return toast('Confirmez d\'abord votre adresse e-mail (lien reçu par e-mail).', { kind: 'warn' });
  let d;
  const f = form({}, [
    field('Nom du projet', input('name', { placeholder: 'Ex. : Lancement du site', required: true })),
    h('div', { class: 'two' },
      field('Date de début', input('start_date', { type: 'date', value: todayIso() })),
      field('Date cible', input('target_date', { type: 'date', required: true }))),
    field('Modèle', h('select', { id: nid(), name: 'template' }, templates.map((t) => h('option', { value: t.key }, t.label))), 'Le modèle prépare colonnes, domaines et types de tickets. Il ne crée aucun ticket.'),
    field('Description (facultatif)', h('textarea', { id: nid(), name: 'description', rows: 2 })),
    h('button', { type: 'submit', class: 'primary' }, 'Créer le projet'),
  ], async (fm) => {
    const r = await api('POST', '/api/projects', { name: val(fm, 'name'), start_date: val(fm, 'start_date'), target_date: val(fm, 'target_date'), template: val(fm, 'template'), description: val(fm, 'description') });
    d.close();
    navigate(`/projets/${r.id}?ajout=1`);
  });
  d = modal('Nouveau projet', f);
  f.elements.name.focus();
}

// ===================================================================
// Projet : tableau, pilotage, décisions, règles, réglages
// ===================================================================
async function viewProject(id, tab, params) {
  let data = await api('GET', `/api/projects/${id}`);
  const container = h('div');
  const present = new Set();
  let undo = null; // dernière action annulable

  // Filtres (mémorisés par utilisateur et par projet)
  const filters = Object.assign({ assignee: '', domain: '', type: '', text: '' }, data.filters || {});
  if (params.get('mes') === '1') { filters.assignee = String(data.me); saveFilters(); }
  function saveFilters() { api('PUT', `/api/projects/${id}/filters`, filters).catch(() => {}); }

  // Temps réel : rechargement léger quand un autre membre modifie le projet.
  const es = new EventSource(`/api/projects/${id}/events`);
  let reloadTimer;
  es.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === 'presence') { present.clear(); msg.users.forEach((u) => present.add(u)); renderHeader(); }
    if (msg.type === 'deleted') { toast('Ce projet vient d\'être supprimé.'); navigate('/'); }
    if (msg.type === 'changed' && msg.by !== data.me) { clearTimeout(reloadTimer); reloadTimer = setTimeout(() => reload(msg.ticket), 150); }
  };
  cleanup.push(() => es.close());

  async function reload(flashId) {
    data = await api('GET', `/api/projects/${id}`);
    render();
    if (flashId) document.querySelector(`[data-ticket="${flashId}"]`)?.classList.add('flash');
  }
  const can = { write: !data.read_only, admin: data.role === 'admin' };
  const member = (uid) => data.members.find((m) => m.id === uid);
  const nameOf = (uid) => member(uid)?.name || 'Non assigné';

  // ---------- En-tête ----------
  const header = h('div');
  function renderHeader() {
    const s = data.summary;
    header.replaceChildren(h('div', { class: 'card' },
      h('div', { class: 'phead' },
        h('div', {}, h('h1', { style: 'margin:0' }, data.project.name), h('div', { class: 'small muted' }, `Du ${fmtDate(data.project.start_date)} au ${fmtDate(data.project.target_date)}`, data.project.archived ? ' · Archivé (lecture seule)' : '')),
        h('span', { class: 'spacer' }),
        h('div', { class: 'kpi' }, h('span', { class: 'countdown' }, s.days_left >= 0 ? `J-${s.days_left}` : `J+${-s.days_left}`), h('span', { class: 'small muted' }, 'avant la date cible')),
        h('div', { class: 'kpi' }, h('b', {}, s.workdays_left), h('span', { class: 'small muted' }, 'jours ouvrés restants')),
        h('div', { class: 'kpi', style: 'min-width:170px' }, h('b', {}, `${s.done} / ${s.total} faits`),
          h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': s.pct, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Avancement du périmètre' }, h('span', { style: `width:${s.pct}%` }))),
        h('div', { class: 'row', 'aria-label': 'Membres connectés' }, data.members.filter((m) => present.has(m.id)).map((m) => h('span', { class: 'avatar online', title: `${m.name} regarde le projet` }, initials(m.name))))),
      data.burndown.alert ? h('div', { class: 'banner-warn', style: 'margin-top:12px' }, '⚠️ La courbe dépasse le rythme idéal depuis 2 jours ouvrés. Pour tenir la date, sortez un ticket du périmètre (glissez-le dans « Plus tard »).') : null));
  }

  // ---------- Onglets ----------
  const tabs = [['tableau', 'Tableau'], ['pilotage', 'Pilotage'], ['decisions', 'Décisions'], ['regles', 'Règles du jeu'], ['reglages', 'Réglages']];
  const tabBar = () => h('nav', { class: 'tabs', 'aria-label': 'Sections du projet' }, tabs.map(([k, l]) => h('a', { href: `/projets/${id}/${k}`, 'data-link': true, class: k === tab ? 'active' : '', 'aria-current': k === tab ? 'page' : null }, l)));
  const body = h('div');

  function render() {
    renderHeader();
    if (tab === 'tableau') body.replaceChildren(renderBoard());
    else if (tab === 'pilotage') body.replaceChildren(renderPilotage());
    else if (tab === 'decisions') renderDecisions();
    else if (tab === 'regles') body.replaceChildren(renderRules());
    else if (tab === 'reglages') body.replaceChildren(renderSettings());
  }

  // ---------- Tableau Kanban ----------
  function visible(t) {
    if (filters.assignee === 'none' && t.assignee_id) return false;
    if (filters.assignee && filters.assignee !== 'none' && String(t.assignee_id) !== filters.assignee) return false;
    if (filters.domain && String(t.domain_id) !== filters.domain) return false;
    if (filters.type && String(t.type_id) !== filters.type) return false;
    if (filters.text && !(t.title + ' ' + t.notes).toLowerCase().includes(filters.text.toLowerCase())) return false;
    return true;
  }

  async function moveTicket(t, columnId, index, { silent = false } = {}) {
    const prev = { column_id: t.column_id, index: data.tickets.filter((x) => x.column_id === t.column_id).sort((a, b) => a.position - b.position).findIndex((x) => x.id === t.id) };
    try {
      const r = await api('PATCH', `/api/tickets/${t.id}`, { column_id: columnId, index });
      r.warnings.forEach((w) => toast(w, { kind: 'warn', duration: 7000 }));
      await reload();
      if (!silent && prev.column_id !== columnId) {
        const colName = data.columns.find((c) => c.id === columnId)?.name;
        undo = () => moveTicket({ ...t, column_id: columnId }, prev.column_id, prev.index, { silent: true });
        toast(`« ${t.title} » → ${colName}`, { action: { label: 'Annuler', run: () => undo && undo() } });
      }
      document.querySelector(`[data-ticket="${t.id}"]`)?.focus();
    } catch (e) { showError(e); reload(); }
  }

  function renderBoard() {
    const main = data.columns.filter((c) => !c.folded), folded = data.columns.filter((c) => c.folded);
    const ordered = [...main, ...folded];
    const sel = (key, label, opts) => h('select', { 'aria-label': label, onchange: (e) => { filters[key] = e.target.value; saveFilters(); body.replaceChildren(renderBoard()); } },
      h('option', { value: '' }, label), opts.map(([v, l]) => h('option', { value: v, selected: filters[key] === String(v) }, l)));
    const filterBar = h('div', { class: 'filters' },
      sel('assignee', 'Tous les responsables', [[String(data.me), 'Mes tickets'], ['none', 'Non assignés'], ...data.members.filter((m) => m.id !== data.me).map((m) => [String(m.id), m.name])]),
      data.domains.length ? sel('domain', 'Tous les domaines', data.domains.map((d) => [String(d.id), d.name])) : null,
      sel('type', 'Tous les types', data.types.map((t) => [String(t.id), t.name])),
      h('input', { type: 'search', placeholder: 'Rechercher…', 'aria-label': 'Rechercher dans les tickets', value: filters.text, oninput: (e) => { filters.text = e.target.value; clearTimeout(e.target._t); e.target._t = setTimeout(() => { saveFilters(); const pos = e.target.selectionStart; body.replaceChildren(renderBoard()); const i = body.querySelector('input[type=search]'); i.focus(); i.setSelectionRange(pos, pos); }, 250); } }),
      (filters.assignee || filters.domain || filters.type || filters.text) ? h('button', { class: 'ghost small', onclick: () => { Object.assign(filters, { assignee: '', domain: '', type: '', text: '' }); saveFilters(); body.replaceChildren(renderBoard()); } }, 'Effacer les filtres') : null,
      h('span', { class: 'spacer' }),
      h('span', { class: 'small muted' }, 'Clavier : Alt + ← → pour changer de colonne, Alt + ↑ ↓ pour réordonner, Entrée pour ouvrir.'));

    const quick = can.write ? quickAdd() : null;

    const colEl = (col) => {
      const tickets = data.tickets.filter((t) => t.column_id === col.id).sort((a, b) => a.position - b.position);
      const shown = tickets.filter(visible);
      const over = col.wip_limit && tickets.length > col.wip_limit;
      const list = h('div', { class: 'col', 'data-col': col.id, role: 'region', 'aria-label': `Colonne ${col.name}` },
        h('div', { class: 'col-head' }, h('span', {}, col.name), h('span', { class: `count ${over ? 'alert' : ''}`, title: col.wip_limit ? `Limite : ${col.wip_limit}` : '' }, col.wip_limit ? `${tickets.length}/${col.wip_limit}` : tickets.length),
          !col.in_scope ? h('span', { class: 'pill', title: 'Hors périmètre : ne compte pas dans l\'avancement' }, 'hors périmètre') : null),
        shown.map((t) => cardEl(t, col, ordered)),
        !shown.length ? h('div', { class: 'small muted center', style: 'padding:14px 0' }, tickets.length ? 'Aucun ticket ne correspond aux filtres' : 'Vide') : null);
      if (can.write) {
        list.addEventListener('dragover', (e) => { e.preventDefault(); list.classList.add('over'); });
        list.addEventListener('dragleave', () => list.classList.remove('over'));
        list.addEventListener('drop', (e) => {
          e.preventDefault(); list.classList.remove('over');
          const tid = Number(e.dataTransfer.getData('text/plain'));
          const t = data.tickets.find((x) => x.id === tid);
          if (!t) return;
          // Index : avant la première carte dont le milieu est sous le curseur.
          const cards = [...list.querySelectorAll('.tcard')].filter((c) => Number(c.dataset.ticket) !== tid);
          let idx = cards.findIndex((c) => e.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
          const colTickets = tickets.filter((x) => x.id !== tid);
          idx = idx === -1 ? colTickets.length : colTickets.findIndex((x) => x.id === Number(cards[idx].dataset.ticket));
          moveTicket(t, col.id, idx);
        });
      }
      return list;
    };

    return h('div', {}, filterBar, quick,
      h('div', { class: 'board' }, main.map(colEl)),
      folded.length ? h('details', { class: 'folded', open: folded.some((c) => data.tickets.some((t) => t.column_id === c.id)) ? true : null },
        h('summary', {}, folded.map((c) => `${c.name} (${data.tickets.filter((t) => t.column_id === c.id).length})`).join(' · ')),
        h('div', { class: 'folded-board' }, folded.map(colEl))) : null);
  }

  function cardEl(t, col, ordered) {
    const domain = data.domains.find((d) => d.id === t.domain_id);
    const type = data.types.find((x) => x.id === t.type_id);
    const mainCols = data.columns.filter((c) => !c.folded);
    const nextCol = !col.folded ? mainCols[mainCols.findIndex((c) => c.id === col.id) + 1] : null;
    const overWip = col.is_wip && t.assignee_id && (data.wip.per_person[t.assignee_id] || 0) > data.wip.limit;
    const el = h('div', {
      class: 'tcard', tabindex: 0, 'data-ticket': t.id, draggable: can.write ? 'true' : null, role: 'button',
      'aria-label': `${t.title}. ${nameOf(t.assignee_id)}. Colonne ${col.name}.`,
      onclick: (e) => { if (!e.target.closest('button')) ticketDialog(t.id); },
      onkeydown: (e) => {
        if (e.key === 'Enter' && e.target === el) { e.preventDefault(); ticketDialog(t.id); return; }
        if (!e.altKey || !can.write) return;
        const ci = ordered.findIndex((c) => c.id === col.id);
        const colTickets = data.tickets.filter((x) => x.column_id === col.id).sort((a, b) => a.position - b.position);
        const ti = colTickets.findIndex((x) => x.id === t.id);
        if (e.key === 'ArrowRight' && ordered[ci + 1]) { e.preventDefault(); moveTicket(t, ordered[ci + 1].id, 9999); }
        if (e.key === 'ArrowLeft' && ordered[ci - 1]) { e.preventDefault(); moveTicket(t, ordered[ci - 1].id, 9999); }
        if (e.key === 'ArrowUp' && ti > 0) { e.preventDefault(); moveTicket(t, col.id, ti - 1, { silent: true }); }
        if (e.key === 'ArrowDown' && ti < colTickets.length - 1) { e.preventDefault(); moveTicket(t, col.id, ti + 1, { silent: true }); }
      },
      ondragstart: (e) => { e.dataTransfer.setData('text/plain', String(t.id)); el.classList.add('dragging'); },
      ondragend: () => el.classList.remove('dragging'),
    },
    h('div', { class: 't' }, t.title),
    h('div', { class: 'meta' },
      domain ? h('span', { class: 'pill accent' }, domain.name) : null,
      type ? h('span', { class: 'pill' }, type.name) : null,
      t.size ? h('span', { class: 'pill', title: 'Taille' }, t.size) : null,
      overWip ? h('span', { class: 'pill warn', title: 'Limite « en cours » dépassée pour ce responsable' }, 'limite') : null,
      t.assignee_id ? h('span', { class: 'avatar', title: nameOf(t.assignee_id) }, initials(nameOf(t.assignee_id))) : null,
      nextCol && can.write ? h('button', { class: 'icon next small', title: `Étape suivante : ${nextCol.name}`, 'aria-label': `Passer à ${nextCol.name}`, onclick: () => moveTicket(t, nextCol.id, 9999) }, '→') : null));
    return el;
  }

  function quickAdd() {
    const ta = h('textarea', { id: nid(), name: 'titles', rows: 1, placeholder: 'Ajouter des tickets : un titre par ligne (collez une liste), puis Entrée' });
    const f = form({ class: 'quickadd row', style: 'margin-bottom:12px;align-items:flex-start' }, [
      h('div', { style: 'flex:1;min-width:240px' }, ta),
      h('button', { type: 'submit', class: 'primary' }, 'Ajouter'),
    ], async (fm) => {
      const titles = val(fm, 'titles').split('\n').map((s) => s.trim()).filter(Boolean);
      if (!titles.length) return;
      const r = await api('POST', `/api/projects/${id}/tickets`, { titles });
      toast(`${r.ids.length} ticket${r.ids.length > 1 ? 's' : ''} ajouté${r.ids.length > 1 ? 's' : ''}.`);
      await reload();
      body.querySelector('.quickadd textarea')?.focus();
    });
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); f.requestSubmit(); } });
    ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(220, ta.scrollHeight + 2) + 'px'; });
    if (params.get('ajout') === '1') setTimeout(() => ta.focus(), 50);
    return f;
  }

  // ---------- Fiche ticket ----------
  async function ticketDialog(tid) {
    const t = data.tickets.find((x) => x.id === tid);
    if (!t) return;
    const ro = !can.write;
    const opts = (list, cur, empty) => [h('option', { value: '' }, empty), list.map((o) => h('option', { value: o.id, selected: o.id === cur }, o.name))];
    const histList = h('ul', { class: 'history small' }, h('li', { class: 'muted' }, 'Chargement…'));
    const canDel = can.admin || t.author_id === data.me;
    let d;
    const f = form({}, [
      field('Titre', input('title', { value: t.title, maxlength: 160, disabled: ro })),
      h('div', { class: 'two' },
        field('Colonne', h('select', { id: nid(), name: 'column_id', disabled: ro }, data.columns.map((c) => h('option', { value: c.id, selected: c.id === t.column_id }, c.name)))),
        field('Responsable', h('select', { id: nid(), name: 'assignee_id', disabled: ro }, opts(data.members, t.assignee_id, 'Non assigné'))),
        field('Domaine', h('select', { id: nid(), name: 'domain_id', disabled: ro }, opts(data.domains, t.domain_id, '—'))),
        field('Type', h('select', { id: nid(), name: 'type_id', disabled: ro }, opts(data.types, t.type_id, '—'))),
        field('Taille', h('select', { id: nid(), name: 'size', disabled: ro }, h('option', { value: '' }, '—'), ['S', 'M', 'L'].map((s) => h('option', { value: s, selected: s === t.size }, s))))),
      field('Notes', h('textarea', { id: nid(), name: 'notes', rows: 5, disabled: ro }, t.notes)),
      h('p', { class: 'small muted' }, `Créé le ${fmtDateTime(t.created_at)}`, t.done_at ? ` · Fait le ${fmtDateTime(t.done_at)}` : ''),
      h('div', { class: 'row' },
        ro ? null : h('button', { type: 'submit', class: 'primary' }, 'Enregistrer'),
        h('span', { class: 'spacer' }),
        !ro && canDel ? h('button', { type: 'button', class: 'danger', onclick: async () => {
          if (!confirm(`Supprimer le ticket « ${t.title} » ?`)) return;
          try {
            await api('DELETE', `/api/tickets/${t.id}`); d.close(); await reload();
            toast('Ticket supprimé.', { action: { label: 'Annuler', run: async () => { await api('POST', `/api/tickets/${t.id}/restore`); reload(); } } });
          } catch (e) { showError(e); }
        } }, 'Supprimer') : null),
      h('h3', { style: 'margin-top:18px' }, 'Historique'), histList,
    ], async (fm) => {
      const num = (v) => (v === '' ? null : Number(v));
      const r = await api('PATCH', `/api/tickets/${t.id}`, { title: val(fm, 'title'), column_id: Number(val(fm, 'column_id')), assignee_id: num(val(fm, 'assignee_id')), domain_id: num(val(fm, 'domain_id')), type_id: num(val(fm, 'type_id')), size: val(fm, 'size') || null, notes: val(fm, 'notes') });
      r.warnings.forEach((w) => toast(w, { kind: 'warn', duration: 7000 }));
      d.close(); await reload();
    });
    d = modal('Ticket', f);
    try {
      const hist = await api('GET', `/api/tickets/${t.id}/history`);
      histList.replaceChildren(...hist.entries.map((e) => h('li', {}, h('b', {}, e.user_name || 'Utilisateur supprimé'), ` · ${fmtDateTime(e.at)} · `,
        e.field === 'création' ? 'a créé le ticket' : e.field === 'suppression' ? 'a supprimé le ticket' : e.field === 'restauration' ? 'a restauré le ticket'
          : `${e.field} : ${e.old_value ?? '—'} → ${e.new_value ?? '—'}`)),
      h('li', { class: 'muted' }, `Auteur : ${hist.author}`));
    } catch { histList.replaceChildren(h('li', {}, 'Historique indisponible.')); }
  }

  // ---------- Pilotage : courbe d'avancement ----------
  function renderPilotage() {
    const pts = data.burndown.points;
    if (!pts.length) return h('div', { class: 'card' }, 'Aucun jour ouvré entre la date de début et la date cible.');
    const W = 760, H = 320, L = 40, R = 16, T = 16, B = 40;
    const max = Math.max(1, data.burndown.total, ...pts.map((p) => p.actual || 0));
    const x = (i) => L + (pts.length === 1 ? 0 : (i * (W - L - R)) / (pts.length - 1));
    const y = (v) => T + (H - T - B) * (1 - v / max);
    const path = (key) => pts.map((p, i) => (p[key] === null ? null : `${x(i)},${y(p[key])}`)).filter(Boolean).join(' ');
    const step = Math.ceil(pts.length / 8);
    const yTicks = [0, Math.round(max / 2), max];
    const chart = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Courbe d'avancement : ${pts.filter((p) => p.actual !== null).slice(-1)[0]?.actual ?? data.burndown.total} tickets restants sur ${data.burndown.total}` },
      svg('g', { class: 'grid' }, yTicks.map((v) => svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v) }))),
      yTicks.map((v) => svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, v)),
      pts.map((p, i) => (i % step === 0 || i === pts.length - 1 ? svg('text', { x: x(i), y: H - 14, 'text-anchor': 'middle' }, p.day.slice(8) + '/' + p.day.slice(5, 7)) : null)),
      svg('polyline', { class: 'ideal', points: path('ideal') }),
      svg('polyline', { class: 'actual', points: path('actual') }),
      // Un point par jour mesuré : la courbe reste visible dès le premier jour.
      pts.map((p, i) => (p.actual === null ? null : svg('circle', { cx: x(i), cy: y(p.actual), r: 4, fill: 'var(--accent)' }, svg('title', {}, `${p.day} : ${p.actual} restants`)))));
    const last = pts.filter((p) => p.actual !== null).slice(-1)[0];
    return h('div', { class: 'stack' },
      h('div', { class: 'card chart' }, h('h2', {}, 'Courbe d\'avancement'),
        h('p', { class: 'small muted' }, 'Tickets restants du périmètre, chaque jour ouvré. ', h('span', { style: 'color:var(--accent);font-weight:700' }, '━ Réel'), '   ', h('span', {}, '┄ Rythme idéal')),
        chart),
      h('div', { class: 'grid' },
        h('div', { class: 'card' }, h('h3', {}, 'Aujourd\'hui'), last ? h('p', {}, `${last.actual} tickets restants pour un idéal de ${Math.round(last.ideal)}.`) : h('p', {}, 'Le projet n\'a pas encore commencé.')),
        h('div', { class: 'card' }, h('h3', {}, 'Charge en cours'), h('ul', { class: 'small' }, data.members.map((m) => {
          const n = data.wip.per_person[m.id] || 0;
          return h('li', {}, `${m.name} : ${n} en cours`, n > data.wip.limit ? h('span', { class: 'pill warn', style: 'margin-left:6px' }, `limite ${data.wip.limit}`) : null);
        }))),
        h('div', { class: 'card' }, h('h3', {}, 'Hors périmètre'), h('p', { class: 'small' }, data.columns.filter((c) => !c.in_scope).map((c) => `${c.name} : ${data.tickets.filter((t) => t.column_id === c.id).length}`).join(' · ') || '—'))));
  }

  // ---------- Décisions ----------
  async function renderDecisions(q = '') {
    const { decisions } = await api('GET', `/api/projects/${id}/decisions?q=${encodeURIComponent(q)}`);
    const list = h('div', { class: 'stack' }, decisions.length ? decisions.map((d) => h('div', { class: 'card' },
      h('div', { class: 'row' }, h('b', {}, d.text), h('span', { class: 'spacer' }), h('span', { class: 'small muted' }, fmtDate(d.decided_at))),
      d.reason ? h('p', { class: 'small', style: 'margin:6px 0' }, 'Raison : ', d.reason) : null,
      h('div', { class: 'row small muted' }, `Tranché par ${d.decider_name || '—'} · noté par ${d.author_name || 'utilisateur supprimé'}`, h('span', { class: 'spacer' }),
        can.write && d.can_delete ? h('button', { class: 'ghost small', onclick: async () => { if (confirm('Supprimer cette décision ?')) { await api('DELETE', `/api/decisions/${d.id}`).catch(showError); renderDecisions(q); } } }, 'Supprimer') : null)))
      : h('p', { class: 'muted' }, q ? 'Aucune décision ne correspond.' : 'Aucune décision notée pour l\'instant.'));
    const search = h('input', { type: 'search', placeholder: 'Rechercher une décision…', 'aria-label': 'Rechercher une décision', value: q, oninput: (e) => { clearTimeout(e.target._t); e.target._t = setTimeout(async () => { await renderDecisions(e.target.value); const i = body.querySelector('input[type=search]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); } });
    const add = can.write ? h('div', { class: 'card' }, h('h2', {}, 'Noter une décision'), form({}, [
      field('Décision', input('text', { placeholder: 'Ex. : Le paiement en plusieurs fois passe en V2' })),
      field('Raison', h('textarea', { id: nid(), name: 'reason', rows: 2 })),
      h('div', { class: 'two' },
        field('Qui tranche', h('select', { id: nid(), name: 'decider_id' }, data.members.map((m) => h('option', { value: m.id, selected: m.id === data.me }, m.name)))),
        field('Date', input('decided_at', { type: 'date', value: todayIso() }))),
      h('button', { type: 'submit', class: 'primary' }, 'Noter'),
    ], async (fm) => { await api('POST', `/api/projects/${id}/decisions`, { text: val(fm, 'text'), reason: val(fm, 'reason'), decider_id: Number(val(fm, 'decider_id')), decided_at: val(fm, 'decided_at') }); toast('Décision notée.'); renderDecisions(); })) : null;
    body.replaceChildren(h('div', { class: 'narrow stack' }, h('p', { class: 'muted' }, 'Ce qui est tranché ne se rediscute pas.'), add, search, list));
  }

  // ---------- Règles du jeu + décideurs par domaine ----------
  function renderRules() {
    const rules = can.write
      ? form({}, [h('textarea', { id: nid(), name: 'rules', rows: 16, 'aria-label': 'Règles du jeu' }, data.project.rules), h('button', { type: 'submit', class: 'primary' }, 'Enregistrer les règles')],
        async (fm) => { await api('PATCH', `/api/projects/${id}`, { rules: val(fm, 'rules') }); toast('Règles enregistrées.'); reload(); })
      : h('pre', { style: 'white-space:pre-wrap;font:inherit' }, data.project.rules);
    const deciders = h('table', { class: 'list' }, h('thead', {}, h('tr', {}, h('th', {}, 'Domaine'), h('th', {}, 'Qui tranche'))),
      h('tbody', {}, data.domains.length ? data.domains.map((d) => h('tr', {}, h('td', {}, d.name), h('td', {},
        can.write ? h('select', { 'aria-label': `Décideur pour ${d.name}`, onchange: async (e) => { await api('PATCH', `/api/domains/${d.id}`, { decider_id: e.target.value ? Number(e.target.value) : null }).catch(showError); reload(); } },
          h('option', { value: '' }, '— à désigner —'), data.members.map((m) => h('option', { value: m.id, selected: m.id === d.decider_id }, m.name))) : nameOf(d.decider_id)))) : h('tr', {}, h('td', { colspan: 2, class: 'muted' }, 'Aucun domaine : ajoutez-en dans Réglages.'))));
    return h('div', { class: 'grid', style: 'grid-template-columns:repeat(auto-fit,minmax(320px,1fr))' },
      h('div', { class: 'card' }, h('h2', {}, 'Règles du jeu'), rules),
      h('div', { class: 'card' }, h('h2', {}, 'Domaines et décideurs'), h('p', { class: 'small muted' }, 'Une question bloquante se tranche en 15 minutes par le décideur du domaine.'), deciders));
  }

  // ---------- Réglages du projet ----------
  function renderSettings() {
    const p = data.project;
    const days = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
    const wd = String(p.workdays).split(',').map(Number);
    if (p.archived) {
      return h('div', { class: 'card narrow stack' }, h('h2', {}, 'Projet archivé'), h('p', {}, 'Un projet archivé est en lecture seule et ne compte pas dans la limite de votre offre.'),
        h('div', { class: 'row' }, h('button', { class: 'primary', disabled: state.org.read_only, onclick: async () => { await api('PATCH', `/api/projects/${id}`, { archived: false }).catch(showError); reload(); } }, 'Désarchiver'),
          can.admin ? h('button', { class: 'danger', onclick: () => deleteProjectDialog() }, 'Supprimer le projet') : null));
    }
    if (!can.write) return h('div', { class: 'card' }, 'Lecture seule.');
    const general = h('div', { class: 'card' }, h('h2', {}, 'Projet'), form({}, [
      field('Nom', input('name', { value: p.name })),
      field('Description', h('textarea', { id: nid(), name: 'description', rows: 2 }, p.description)),
      h('div', { class: 'two' }, field('Date de début', input('start_date', { type: 'date', value: p.start_date })), field('Date cible', input('target_date', { type: 'date', value: p.target_date }))),
      h('fieldset', { class: 'field', style: 'border:0;padding:0' }, h('legend', { style: 'font-weight:600;font-size:.88rem;margin-bottom:4px' }, 'Jours ouvrés'),
        h('div', { class: 'row' }, days.map((dname, i) => h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'wd', value: i + 1, checked: wd.includes(i + 1) }), dname)))),
      h('label', { class: 'check field' }, h('input', { type: 'checkbox', name: 'exclude_holidays', checked: p.exclude_holidays }), 'Exclure les jours fériés français'),
      field('Limite « en cours » par personne', input('wip_per_person', { type: 'number', min: 1, max: 20, value: p.wip_per_person }), 'Au-delà, une alerte s\'affiche (jamais de blocage).'),
      h('button', { type: 'submit', class: 'primary' }, 'Enregistrer'),
    ], async (fm) => {
      const checked = [...fm.querySelectorAll('input[name=wd]:checked')].map((c) => c.value).join(',');
      if (!checked) throw new Error('Choisissez au moins un jour ouvré.');
      await api('PATCH', `/api/projects/${id}`, { name: val(fm, 'name'), description: val(fm, 'description'), start_date: val(fm, 'start_date'), target_date: val(fm, 'target_date'), workdays: checked, exclude_holidays: fm.elements.exclude_holidays.checked, wip_per_person: Number(val(fm, 'wip_per_person')) });
      toast('Projet enregistré.'); reload();
    }));

    // Colonnes : renommer, limite, périmètre, ordre, ajout, suppression.
    const sorted = [...data.columns].sort((a, b) => a.position - b.position);
    const moveCol = async (i, dir) => { const ids = sorted.map((c) => c.id); [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]]; await api('PUT', `/api/projects/${id}/columns/order`, { ids }).catch(showError); reload(); };
    const colRows = sorted.map((c, i) => h('tr', {},
      h('td', {}, h('input', { value: c.name, 'aria-label': 'Nom de la colonne', onchange: async (e) => { await api('PATCH', `/api/columns/${c.id}`, { name: e.target.value }).catch(showError); reload(); } })),
      h('td', {}, h('input', { type: 'number', min: 1, style: 'width:70px', value: c.wip_limit ?? '', placeholder: '—', 'aria-label': `Limite de la colonne ${c.name}`, onchange: async (e) => { await api('PATCH', `/api/columns/${c.id}`, { wip_limit: e.target.value ? Number(e.target.value) : null }).catch(showError); reload(); } })),
      h('td', {}, h('input', { type: 'checkbox', checked: !!c.in_scope, 'aria-label': `${c.name} dans le périmètre`, onchange: async (e) => { await api('PATCH', `/api/columns/${c.id}`, { in_scope: e.target.checked }).catch(showError); reload(); } })),
      h('td', {}, h('input', { type: 'checkbox', checked: !!c.folded, 'aria-label': `${c.name} repliée sous le tableau`, onchange: async (e) => { await api('PATCH', `/api/columns/${c.id}`, { folded: e.target.checked }).catch(showError); reload(); } })),
      h('td', { class: 'row', style: 'flex-wrap:nowrap' },
        h('button', { class: 'icon', 'aria-label': 'Monter', disabled: i === 0, onclick: () => moveCol(i, -1) }, '↑'),
        h('button', { class: 'icon', 'aria-label': 'Descendre', disabled: i === sorted.length - 1, onclick: () => moveCol(i, 1) }, '↓'),
        h('button', { class: 'icon', 'aria-label': `Supprimer la colonne ${c.name}`, onclick: async () => { if (confirm(`Supprimer la colonne « ${c.name} » ?`)) { await api('DELETE', `/api/columns/${c.id}`).catch(showError); reload(); } } }, '🗑'))));
    const columns = h('div', { class: 'card' }, h('h2', {}, 'Colonnes'),
      h('div', { style: 'overflow-x:auto' }, h('table', { class: 'list' }, h('thead', {}, h('tr', {}, h('th', {}, 'Nom'), h('th', {}, 'Limite'), h('th', {}, 'Périmètre'), h('th', {}, 'Repliée'), h('th', {}, ''))), h('tbody', {}, colRows))),
      form({ class: 'row', style: 'margin-top:10px' }, [h('div', { style: 'flex:1' }, input('name', { placeholder: 'Nouvelle colonne', 'aria-label': 'Nom de la nouvelle colonne' })), h('button', { type: 'submit' }, 'Ajouter')],
        async (fm) => { await api('POST', `/api/projects/${id}/columns`, { name: val(fm, 'name') }); reload(); }));

    const listEditor = (title, items, base, createUrl) => h('div', { class: 'card' }, h('h2', {}, title),
      h('ul', { style: 'padding:0;list-style:none' }, items.map((it) => h('li', { class: 'row', style: 'margin-bottom:6px' },
        h('input', { value: it.name, style: 'flex:1;width:auto', 'aria-label': `Renommer ${it.name}`, onchange: async (e) => { await api('PATCH', `${base}/${it.id}`, { name: e.target.value }).catch(showError); reload(); } }),
        h('button', { class: 'icon', 'aria-label': `Supprimer ${it.name}`, onclick: async () => { if (confirm(`Supprimer « ${it.name} » ? Les tickets concernés n'auront plus de valeur.`)) { await api('DELETE', `${base}/${it.id}`).catch(showError); reload(); } } }, '🗑')))),
      form({ class: 'row' }, [h('div', { style: 'flex:1' }, input('name', { placeholder: 'Ajouter…', 'aria-label': `Ajouter à ${title}` })), h('button', { type: 'submit' }, 'Ajouter')],
        async (fm) => { await api('POST', createUrl, { name: val(fm, 'name') }); reload(); }));

    const actions = h('div', { class: 'card' }, h('h2', {}, 'Actions'), h('div', { class: 'row' },
      h('button', { onclick: async () => { try { const r = await api('POST', `/api/projects/${id}/duplicate`, {}); toast('Projet dupliqué (structure seule, sans tickets).'); navigate(`/projets/${r.id}/reglages`); } catch (e) { showError(e); } } }, 'Dupliquer la structure'),
      h('button', { onclick: async () => { if (confirm('Archiver ce projet ? Il passera en lecture seule.')) { await api('PATCH', `/api/projects/${id}`, { archived: true }).catch(showError); reload(); } } }, 'Archiver'),
      can.admin ? h('button', { class: 'danger', onclick: () => deleteProjectDialog() }, 'Supprimer le projet') : null));

    return h('div', { class: 'grid', style: 'grid-template-columns:repeat(auto-fit,minmax(340px,1fr))' }, general, columns,
      listEditor('Domaines', data.domains, '/api/domains', `/api/projects/${id}/domains`),
      listEditor('Types de tickets', data.types, '/api/types', `/api/projects/${id}/types`), actions);
  }

  function deleteProjectDialog() {
    let d;
    const f = form({}, [
      h('p', {}, 'Le projet partira 30 jours dans la corbeille, puis sera supprimé définitivement avec ses tickets et ses décisions.'),
      field(`Retapez « ${data.project.name} » pour confirmer`, input('confirm_name', { autocomplete: 'off' })),
      h('button', { type: 'submit', class: 'danger' }, 'Supprimer le projet'),
    ], async (fm) => { await api('DELETE', `/api/projects/${id}`, { confirm_name: val(fm, 'confirm_name') }); d.close(); toast('Projet placé dans la corbeille.'); navigate('/'); });
    d = modal('Supprimer le projet', f);
  }

  render();
  container.append(header, tabBar(), body);
  return layout(container, 'projets');
}

// ===================================================================
// Équipe (membres, invitations, organisation)
// ===================================================================
async function viewTeam() {
  const r = await api('GET', '/api/org');
  const isAdmin = r.role === 'admin';
  const ro = r.org.read_only;
  const rows = r.members.map((m) => h('tr', {},
    h('td', {}, h('div', { class: 'row' }, h('span', { class: 'avatar' }, initials(m.name)), h('div', {}, h('div', {}, m.name, m.id === state.me.id ? ' (vous)' : ''), h('div', { class: 'small muted' }, m.email)))),
    h('td', {}, isAdmin && !ro ? h('select', { 'aria-label': `Rôle de ${m.name}`, style: 'width:auto', onchange: async (e) => { try { await api('PATCH', `/api/org/members/${m.id}`, { role: e.target.value }); toast('Rôle modifié.'); } catch (ex) { showError(ex); } navigate('/equipe', true); } },
      ['admin', 'collaborateur'].map((x) => h('option', { value: x, selected: m.role === x }, x))) : m.role),
    h('td', { class: 'small' }, fmtDate(m.joined_at)),
    h('td', { class: 'small' }, m.last_access ? fmtDateTime(m.last_access) : '—'),
    h('td', {}, isAdmin && !ro ? h('button', { class: 'ghost small', onclick: async () => {
      if (!confirm(`Retirer ${m.name} de l'organisation ? Ses tickets passeront « Non assigné ».`)) return;
      try { await api('DELETE', `/api/org/members/${m.id}`); toast(`${m.name} a été retiré(e).`); } catch (ex) { showError(ex); }
      if (m.id === state.me.id) navigate('/'); else navigate('/equipe', true);
    } }, 'Retirer') : null)));

  const invite = isAdmin && !ro ? h('div', { class: 'card' }, h('h2', {}, 'Inviter un membre'),
    h('p', { class: 'small muted' }, `Offre ${r.plan.label} : ${r.usage.members + r.usage.pending} / ${r.plan.members} membres (invitations en attente comprises).`),
    form({}, [h('div', { class: 'two' }, field('E-mail', input('email', { type: 'email' })),
      field('Rôle', h('select', { id: nid(), name: 'role' }, h('option', { value: 'collaborateur' }, 'Collaborateur'), h('option', { value: 'admin' }, 'Admin')))),
    h('button', { type: 'submit', class: 'primary' }, 'Envoyer l\'invitation')],
    async (fm) => {
      try { await api('POST', '/api/org/invitations', { email: val(fm, 'email'), role: val(fm, 'role') }); }
      catch (e) { if (e.code === 'PLAN_LIMIT') { toast(e.message, { kind: 'warn', action: { label: 'Voir les offres', run: () => navigate('/abonnement') }, duration: 9000 }); return; } throw e; }
      toast('Invitation envoyée (valable 7 jours).'); navigate('/equipe', true);
    }),
    r.invitations.length ? h('div', {}, h('h3', { style: 'margin-top:16px' }, 'Invitations en attente'), h('table', { class: 'list' }, h('tbody', {}, r.invitations.map((i) => h('tr', {},
      h('td', {}, i.email), h('td', { class: 'small' }, i.role), h('td', { class: 'small muted' }, i.expires_at < Date.now() ? 'Expirée' : `Expire le ${fmtTs(i.expires_at)}`),
      h('td', { class: 'row' },
        h('button', { class: 'small', onclick: async () => { await api('POST', `/api/org/invitations/${i.id}/resend`).catch(showError); toast('Invitation renvoyée.'); navigate('/equipe', true); } }, 'Renvoyer'),
        h('button', { class: 'ghost small', onclick: async () => { await api('DELETE', `/api/org/invitations/${i.id}`).catch(showError); navigate('/equipe', true); } }, 'Annuler'))))))) : null) : null;

  const orgCard = isAdmin ? h('div', { class: 'card' }, h('h2', {}, 'Organisation'),
    ro ? h('p', {}, r.org.name) : form({}, [
      field('Nom', input('name', { value: r.org.name })),
      field('Logo (PNG, JPEG, SVG ou WebP, 200 Ko max.)', input('logo', { type: 'file', accept: 'image/png,image/jpeg,image/svg+xml,image/webp' })),
      r.org.logo ? h('img', { src: r.org.logo, alt: 'Logo actuel', style: 'max-height:48px;display:block;margin-bottom:10px' }) : null,
      h('button', { type: 'submit', class: 'primary' }, 'Enregistrer'),
    ], async (fm) => {
      const file = fm.elements.logo.files[0];
      const body = { name: val(fm, 'name') };
      if (file) body.logo = await new Promise((res, rej) => { const rd = new FileReader(); rd.onload = () => res(rd.result); rd.onerror = rej; rd.readAsDataURL(file); });
      await api('PATCH', '/api/org', body); toast('Organisation enregistrée.'); navigate('/equipe', true);
    }),
    h('h3', { style: 'margin-top:16px' }, 'Vos données'),
    h('p', { class: 'small muted' }, 'Export complet (JSON) de tous les projets, tickets, historiques et décisions de l\'organisation.'),
    h('a', { class: 'btn', href: '/api/org/export', download: true }, 'Exporter les données'),
    h('h3', { style: 'margin-top:16px;color:var(--danger)' }, 'Zone sensible'),
    h('button', { class: 'danger', onclick: () => {
      let d;
      const f = form({}, [h('p', {}, 'Toutes les données de l\'organisation seront supprimées définitivement. Pensez à les exporter avant.'),
        field(`Retapez « ${r.org.name} » pour confirmer`, input('confirm_name', { autocomplete: 'off' })), h('button', { type: 'submit', class: 'danger' }, 'Supprimer définitivement')],
      async (fm) => { await api('DELETE', '/api/org', { confirm_name: val(fm, 'confirm_name') }); d.close(); navigate('/'); });
      d = modal('Supprimer l\'organisation', f);
    } }, 'Supprimer l\'organisation')) : null;

  return layout(h('div', { class: 'stack' },
    h('div', {}, pastille(state.org.name), h('h1', {}, 'Équipe')),
    h('div', { class: 'card', style: 'overflow-x:auto' }, h('table', { class: 'list' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Membre'), h('th', {}, 'Rôle'), h('th', {}, 'Arrivée'), h('th', {}, 'Dernier accès'), h('th', {}, ''))), h('tbody', {}, rows)),
    h('p', { class: 'small muted' }, 'Admin : peut tout faire. Collaborateur : tout sauf supprimer un projet, gérer les membres et supprimer les tickets des autres.')),
    invite, orgCard), 'equipe');
}

// ===================================================================
// Abonnement (paiement simulé)
// ===================================================================
async function viewBilling() {
  const b = await api('GET', '/api/org/billing');
  let cycle = b.billing_cycle || 'mensuel';
  const plansBox = h('div', { class: 'grid' });
  const drawPlans = () => plansBox.replaceChildren(...b.plans.map((p) => {
    const current = b.sub_status === 'active' && b.plan === p.key && b.billing_cycle === cycle;
    return h('div', { class: `card plan ${b.plan === p.key && b.sub_status === 'active' ? 'current' : ''}` },
      h('h2', {}, p.label),
      h('div', { class: 'price' }, cycle === 'annuel' ? `${p.annual} € HT/an` : `${p.price} € HT/mois`),
      cycle === 'annuel' ? h('div', { class: 'small muted' }, '2 mois offerts') : null,
      h('ul', { class: 'small' }, h('li', {}, `${p.members} membres`), h('li', {}, p.projects ? `${p.projects} projets actifs` : 'Projets illimités')),
      current ? h('span', { class: 'pill accent' }, 'Offre actuelle') : h('button', { class: 'primary', onclick: () => payDialog(p) }, b.sub_status === 'active' ? 'Changer pour cette offre' : 'Choisir'));
  }));
  function payDialog(p) {
    let d;
    const f = form({}, [
      h('p', {}, `Offre ${p.label} – ${cycle === 'annuel' ? `${p.annual} € HT par an` : `${p.price} € HT par mois`}.`),
      h('div', { class: 'notice small' }, 'Mode démonstration : aucun paiement réel. Carte acceptée : 4242 4242 4242 4242 ; carte refusée : 4000 0000 0000 0002.'),
      field('Numéro de carte', input('card', { inputmode: 'numeric', autocomplete: 'off', placeholder: '4242 4242 4242 4242' })),
      h('button', { type: 'submit', class: 'primary' }, 'Payer'),
    ], async (fm) => {
      await api('POST', '/api/org/billing/subscribe', { plan: p.key, cycle, card: val(fm, 'card') });
      d.close(); toast('Abonnement activé. Merci !'); navigate('/abonnement', true);
    });
    d = modal('Paiement', f);
  }
  drawPlans();
  const status = b.read_only ? h('div', { class: 'banner-warn' }, `Essai terminé : lecture seule. Données conservées jusqu'au ${fmtTs(b.purge_at)}.`)
    : b.sub_status === 'trial' ? h('div', { class: 'notice' }, `Essai gratuit jusqu'au ${fmtTs(b.trial_ends_at)} (5 membres, 1 projet).`)
      : h('div', { class: 'notice' }, `Offre active : ${b.plans.find((p) => p.key === b.plan)?.label} (${b.billing_cycle}).`);
  return layout(h('div', { class: 'stack' },
    h('div', {}, pastille('Votre offre'), h('h1', {}, 'Abonnement')), status,
    h('p', { class: 'small muted' }, `Utilisation : ${b.usage.members} membres, ${b.usage.pending} invitation(s) en attente, ${b.usage.projects} projet(s) actif(s). Un projet archivé ne compte pas.`),
    h('div', { class: 'row', role: 'group', 'aria-label': 'Rythme de paiement' },
      ['mensuel', 'annuel'].map((c) => h('button', { class: c === cycle ? 'primary' : '', 'data-no-arrow': 'true', 'aria-pressed': String(c === cycle), onclick: (e) => { cycle = c; e.currentTarget.parentElement.querySelectorAll('button').forEach((x) => { x.classList.toggle('primary', x.textContent.toLowerCase().startsWith(c)); x.setAttribute('aria-pressed', String(x.textContent.toLowerCase().startsWith(c))); }); drawPlans(); } }, c === 'mensuel' ? 'Mensuel' : 'Annuel (2 mois offerts)'))),
    plansBox,
    h('div', { class: 'card' }, h('h2', {}, 'Factures'), b.invoices.length ? h('table', { class: 'list' }, h('tbody', {}, b.invoices.map((i) => h('tr', {},
      h('td', {}, i.number), h('td', {}, fmtDate(i.created_at)), h('td', {}, `${i.amount_ht.toFixed(2)} € HT`), h('td', {}, h('a', { href: `/api/org/invoices/${i.id}`, target: '_blank', rel: 'noopener' }, 'Télécharger'))))))
      : h('p', { class: 'muted' }, 'Aucune facture pour l\'instant.'))), 'abonnement');
}

// ===================================================================
// Profil
// ===================================================================
function viewProfile() {
  const u = state.me;
  return layout(h('div', { class: 'narrow stack' },
    h('h1', {}, 'Mon profil'),
    h('div', { class: 'card' }, form({}, [
      field('Nom', input('name', { value: u.name })),
      field('E-mail', input('email', { value: u.email, disabled: true })),
      field('Thème', h('select', { id: nid(), name: 'theme' }, [['clair', 'Clair'], ['sombre', 'Sombre'], ['auto', 'Automatique (selon l\'ordinateur)']].map(([v, l]) => h('option', { value: v, selected: u.theme === v }, l)))),
      field('Langue', h('select', { id: nid(), disabled: true }, h('option', {}, 'Français'))),
      h('h3', {}, 'E-mails'),
      h('label', { class: 'check field' }, h('input', { type: 'checkbox', name: 'notif_assign', checked: u.notif_assign }), 'Quand un ticket m\'est assigné'),
      h('label', { class: 'check field' }, h('input', { type: 'checkbox', name: 'notif_daily', checked: u.notif_daily }), 'Résumé quotidien de mes tickets ouverts'),
      h('button', { type: 'submit', class: 'primary' }, 'Enregistrer'),
    ], async (f) => {
      await api('PATCH', '/api/me', { name: val(f, 'name'), theme: val(f, 'theme'), notif_assign: f.elements.notif_assign.checked, notif_daily: f.elements.notif_daily.checked });
      toast('Profil enregistré.'); route();
    })),
    h('div', { class: 'card' }, h('h2', {}, 'Mot de passe'), form({}, [
      field('Mot de passe actuel', input('current_password', { type: 'password', autocomplete: 'current-password' })),
      field('Nouveau mot de passe', input('new_password', { type: 'password', autocomplete: 'new-password' }), '8 caractères minimum.'),
      field('Confirmer le nouveau mot de passe', input('new_password_confirm', { type: 'password', autocomplete: 'new-password' })),
      h('button', { type: 'submit' }, 'Changer le mot de passe'),
    ], async (f) => { checkConfirm(f, 'new_password', 'new_password_confirm'); await api('PATCH', '/api/me', { current_password: val(f, 'current_password'), new_password: val(f, 'new_password') }); f.reset(); toast('Mot de passe modifié.'); }))));
}

// ===================================================================
// Retours utilisateurs : formulaire, mes retours, vue de l'équipe produit
// ===================================================================
const FEEDBACK_TYPES = [['suggestion', 'Suggestion'], ['bug', 'Problème / bug'], ['question', 'Question'], ['autre', 'Autre']];
const FEEDBACK_STATUS = { nouveau: 'Nouveau', en_cours: 'En cours', traite: 'Traité' };
const FEEDBACK_PAGES = ['Général', 'Tableau', 'Tickets', 'Pilotage', 'Décisions', 'Règles du jeu', 'Réglages du projet', 'Équipe', 'Abonnement', 'Profil', 'Inscription / connexion'];
const typeLabel = (t) => (FEEDBACK_TYPES.find(([k]) => k === t) || [t, t])[1];
const stars = (n) => (n ? '★'.repeat(n) + '☆'.repeat(5 - n) : '—');

async function viewFeedback() {
  const { feedback: mine } = await api('GET', '/api/feedback/mine');
  let rating = null;

  // Type de retour : boutons radio présentés en pilules.
  const typeGroup = h('div', { class: 'choix', role: 'radiogroup', 'aria-label': 'Type de retour' },
    FEEDBACK_TYPES.map(([v, l], i) => h('label', { class: 'choix-pilule' }, h('input', { type: 'radio', name: 'type', value: v, checked: i === 0 }), h('span', {}, l))));
  // Note de 1 à 5 (facultative), utilisable au clavier.
  const starBox = h('div', { class: 'etoiles', role: 'radiogroup', 'aria-label': 'Note de satisfaction, de 1 à 5' });
  const drawStars = () => starBox.replaceChildren(...[1, 2, 3, 4, 5].map((n) => h('button', {
    type: 'button', class: `etoile ${rating && n <= rating ? 'on' : ''}`, role: 'radio', 'aria-checked': String(rating === n), 'aria-label': `${n} sur 5`,
    onclick: () => { rating = rating === n ? null : n; drawStars(); starBox.querySelectorAll('button')[n - 1].focus(); },
  }, '★')));
  drawStars();

  const thanks = h('div', { class: 'notice hidden', role: 'status' }, 'Merci ! Votre retour a bien été envoyé à l\'équipe CapJ.');
  const f = form({}, [
    h('fieldset', { class: 'field', style: 'border:0;padding:0;margin:0 0 12px' }, h('legend', { class: 'legende' }, 'Type de retour'), typeGroup),
    h('div', { class: 'field' }, h('div', { class: 'legende' }, 'Votre satisfaction (facultatif)'), starBox),
    field('Écran concerné', h('select', { id: nid(), name: 'page' }, FEEDBACK_PAGES.map((p) => h('option', { value: p }, p)))),
    field('Votre message', h('textarea', { id: nid(), name: 'message', rows: 6, maxlength: 5000, placeholder: 'Ce qui vous plaît, ce qui vous gêne, ce qui vous manque…' }),
      'Pour un problème : ce que vous faisiez, ce qui s\'est passé, ce que vous attendiez.'),
    h('label', { class: 'check field' }, h('input', { type: 'checkbox', name: 'contact_ok', checked: true }), 'J\'accepte que l\'équipe CapJ me recontacte par e-mail à ce sujet'),
    h('p', { class: 'small muted' }, 'Votre nom et le nom de votre organisation sont joints au retour ; votre e-mail seulement si vous acceptez d\'être recontacté(e).'),
    h('button', { type: 'submit', class: 'primary' }, 'Envoyer mon retour'),
  ], async (fm) => {
    await api('POST', '/api/feedback', { type: fm.querySelector('input[name=type]:checked').value, rating, page: val(fm, 'page'), message: val(fm, 'message'), contact_ok: fm.elements.contact_ok.checked });
    fm.reset(); rating = null; drawStars();
    thanks.classList.remove('hidden');
    renderMine((await api('GET', '/api/feedback/mine')).feedback);
    if (adminBox) await renderAdmin(adminBox); // la vue équipe se met aussi à jour
  });

  const mineBox = h('div');
  function renderMine(list) {
    mineBox.replaceChildren(list.length ? h('table', { class: 'list' }, h('thead', {}, h('tr', {}, h('th', {}, 'Date'), h('th', {}, 'Type'), h('th', {}, 'Message'), h('th', {}, 'Statut'))),
      h('tbody', {}, list.map((x) => h('tr', {}, h('td', { class: 'small' }, fmtDate(x.created_at)), h('td', { class: 'small' }, typeLabel(x.type)),
        h('td', { class: 'small' }, x.message.length > 140 ? x.message.slice(0, 140) + '…' : x.message), h('td', {}, h('span', { class: `pill statut-${x.status}` }, FEEDBACK_STATUS[x.status]))))))
      : h('p', { class: 'muted' }, 'Vous n\'avez encore envoyé aucun retour.'));
  }
  renderMine(mine);

  const adminBox = state.productAdmin ? h('div', { class: 'card' }) : null;
  if (adminBox) await renderAdmin(adminBox);

  return layout(h('div', { class: 'stack' },
    h('div', { class: 'narrow stack' },
      h('div', {}, pastille('Votre avis compte'), h('h1', {}, 'Donner mon avis'), h('p', { class: 'muted' }, 'Une idée, un problème, une question ? Chaque retour est lu par l\'équipe et nous aide à améliorer CapJ.')),
      thanks,
      h('div', { class: 'card' }, f),
      h('div', { class: 'card' }, h('h2', {}, 'Mes retours'), mineBox)),
    adminBox), 'retours');
}

// Vue de l'équipe produit : tous les retours, filtres, statut et note interne.
async function renderAdmin(box, filters = { status: '', type: '' }) {
  const q = new URLSearchParams(filters).toString();
  const { feedback, stats } = await api('GET', `/api/feedback?${q}`);
  const sel = (key, label, opts) => h('select', { 'aria-label': label, style: 'width:auto', onchange: (e) => { renderAdmin(box, { ...filters, [key]: e.target.value }); } },
    h('option', { value: '' }, label), opts.map(([v, l]) => h('option', { value: v, selected: filters[key] === v }, l)));
  box.replaceChildren(
    h('div', { class: 'row' }, h('div', {}, pastille('Équipe produit'), h('h2', { style: 'margin:0' }, 'Tous les retours')), h('span', { class: 'spacer' }),
      h('span', { class: 'small muted' }, `${stats.total} retour(s) · ${stats.nouveaux} nouveau(x) · satisfaction moyenne ${stats.moyenne ?? '—'}/5 (${stats.notes} note(s))`)),
    h('div', { class: 'filters', style: 'margin-top:12px' }, sel('status', 'Tous les statuts', Object.entries(FEEDBACK_STATUS)), sel('type', 'Tous les types', FEEDBACK_TYPES)),
    feedback.length ? h('div', { style: 'overflow-x:auto' }, h('table', { class: 'list' },
      h('thead', {}, h('tr', {}, ['Date', 'De', 'Type', 'Note', 'Écran', 'Message', 'Statut', 'Note interne'].map((t) => h('th', {}, t)))),
      h('tbody', {}, feedback.map((x) => h('tr', {},
        h('td', { class: 'small', style: 'white-space:nowrap' }, fmtDateTime(x.created_at)),
        h('td', { class: 'small' }, h('div', {}, x.user_name || 'Utilisateur supprimé'), x.user_email ? h('a', { href: `mailto:${x.user_email}` }, x.user_email) : h('span', { class: 'muted' }, 'pas de recontact'), h('div', { class: 'muted' }, x.org_name || '')),
        h('td', { class: 'small' }, typeLabel(x.type)),
        h('td', { class: 'small', style: 'white-space:nowrap', 'aria-label': x.rating ? `${x.rating} sur 5` : 'pas de note' }, stars(x.rating)),
        h('td', { class: 'small' }, x.page || '—'),
        h('td', { class: 'small', style: 'min-width:260px;white-space:pre-wrap' }, x.message),
        h('td', {}, h('select', { 'aria-label': 'Statut du retour', style: 'width:auto', onchange: async (e) => { await api('PATCH', `/api/feedback/${x.id}`, { status: e.target.value }).catch(showError); toast('Statut mis à jour.'); } },
          Object.entries(FEEDBACK_STATUS).map(([v, l]) => h('option', { value: v, selected: x.status === v }, l)))),
        h('td', {}, h('textarea', { rows: 2, style: 'min-width:180px;min-height:44px', 'aria-label': 'Note interne', placeholder: 'Visible par l\'équipe seulement',
          onchange: async (e) => { await api('PATCH', `/api/feedback/${x.id}`, { internal_note: e.target.value }).catch(showError); toast('Note enregistrée.'); } }, x.internal_note))))))) 
      : h('p', { class: 'muted' }, 'Aucun retour pour ces filtres.'));
}

// ===================================================================
// Corbeille (admin)
// ===================================================================
async function viewTrash() {
  const { projects } = await api('GET', '/api/trash');
  return layout(h('div', { class: 'narrow stack' }, h('h1', {}, 'Corbeille'),
    h('p', { class: 'muted' }, 'Les projets supprimés y restent 30 jours, puis sont effacés définitivement.'),
    projects.length ? h('div', { class: 'card' }, h('table', { class: 'list' }, h('tbody', {}, projects.map((p) => h('tr', {},
      h('td', {}, p.name), h('td', { class: 'small muted' }, `Suppression définitive le ${fmtTs(p.purge_at)}`),
      h('td', {}, h('button', { onclick: async () => { try { await api('POST', `/api/trash/${p.id}/restore`); toast('Projet restauré.'); navigate('/corbeille', true); } catch (e) { showError(e); } } }, 'Restaurer')))))))
      : h('p', {}, 'La corbeille est vide.')), 'corbeille');
}

// ===================================================================
// Boîte d'envoi simulée (développement)
// ===================================================================
async function viewMails() {
  const { mails } = await api('GET', '/api/dev/mails');
  const linkify = (text) => text.split(/(https?:\/\/\S+)/g).map((part) => (/^https?:\/\//.test(part) ? h('a', { href: part.replace(/^https?:\/\/[^/]+/, '') }, part) : part));
  return layout(h('div', { class: 'narrow stack' }, h('h1', {}, 'E-mails envoyés (développement)'),
    h('p', { class: 'muted small' }, 'En production, ces e-mails partent par un prestataire d\'envoi hébergé en UE. Cette page n\'existe qu\'en développement.'),
    h('div', { class: 'row' }, h('button', { onclick: async () => { const r = await api('POST', '/api/dev/daily-digest'); toast(`${r.sent} résumé(s) envoyé(s).`); navigate('/dev/mails', true); } }, 'Envoyer le résumé quotidien'),
      state.org ? h('button', { onclick: async () => { if (confirm('Simuler la fin de l\'essai pour cette organisation ?')) { await api('POST', '/api/dev/expire-trial'); navigate('/', true); } } }, 'Simuler la fin de l\'essai') : null),
    mails.length ? mails.map((m) => h('div', { class: 'card' }, h('div', { class: 'small muted' }, `${fmtDateTime(m.created_at)} · à ${m.to_email}`), h('b', {}, m.subject), h('pre', { style: 'white-space:pre-wrap;font:inherit;margin:8px 0 0' }, linkify(m.body))))
      : h('p', {}, 'Aucun e-mail.')), 'mails');
}

route();
