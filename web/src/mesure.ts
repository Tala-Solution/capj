// Mesure d'usage et erreurs de l'interface, avec PostHog. Rien n'est chargé ni envoyé sans l'accord du visiteur.
// Jamais transmis : nom, e-mail, titres de pages, textes saisis, contenu des projets, paramètres d'adresse (jetons).
import type { PostHog, Properties } from 'posthog-js/dist/module.no-external';
import { POSTHOG_CLE, POSTHOG_HOTE } from '../../server/posthog';
import type { MeResponse } from './types';

export const MESURE_ACTIVE = POSTHOG_CLE !== '';
const CLE_CHOIX = 'capj-mesure';
const DUREE_CHOIX = 182 * 86400000; // on redemande au bout de 6 mois (recommandation de la CNIL)
export type Choix = 'oui' | 'non';

// ---------- Choix du visiteur ----------
const ecouteurs = new Set<() => void>();
export function lireChoix(): Choix | null {
  try {
    const c = JSON.parse(localStorage.getItem(CLE_CHOIX) || 'null') as { choix: Choix; le: number } | null;
    return c && Date.now() - c.le < DUREE_CHOIX && (c.choix === 'oui' || c.choix === 'non') ? c.choix : null;
  } catch { return null; }
}
export function suivreChoix(fn: () => void): () => void {
  ecouteurs.add(fn);
  return () => { ecouteurs.delete(fn); };
}
export function choisir(choix: Choix | null): void {
  try {
    if (choix) localStorage.setItem(CLE_CHOIX, JSON.stringify({ choix, le: Date.now() }));
    else localStorage.removeItem(CLE_CHOIX);
  } catch { /* stockage refusé par le navigateur : le bandeau reviendra */ }
  if (choix === 'oui') {
    client?.opt_in_capturing({ captureEventName: false });
    pageVue(location.pathname);
  } else {
    client?.opt_out_capturing();
    client?.reset();
    effacerTraces();
  }
  ecouteurs.forEach((fn) => fn());
}
// Retrait de l'accord : le cookie et les données de PostHog sont supprimés du navigateur.
function effacerTraces(): void {
  for (const c of document.cookie.split('; ')) {
    const nom = c.split('=')[0];
    if (nom.startsWith('ph_')) document.cookie = `${nom}=; Path=/; Max-Age=0`;
  }
  for (const s of [localStorage, sessionStorage]) for (const k of Object.keys(s)) if (k.startsWith('ph_') || k.startsWith('__ph_')) s.removeItem(k);
}

// ---------- Client PostHog, chargé à la première utilisation ----------
let client: PostHog | null = null;
let chargement: Promise<PostHog | null> | null = null;
const permise = (): boolean => MESURE_ACTIVE && typeof window !== 'undefined' && !['localhost', '127.0.0.1'].includes(location.hostname) && lireChoix() === 'oui';

// Adresse sans identifiant de projet ni paramètres, sauf ceux des campagnes (utm_…).
export const cheminAnonyme = (p: string): string => p.replace(/\/\d+(?=\/|$)/g, '/:id');
function adresseAnonyme(valeur: string): string {
  try {
    const u = new URL(valeur);
    const utm = new URLSearchParams([...u.searchParams].filter(([k]) => k.startsWith('utm_'))).toString();
    return u.origin + cheminAnonyme(u.pathname) + (utm ? `?${utm}` : '');
  } catch { return ''; }
}
function nettoyer(props: Properties | undefined): void {
  if (!props) return;
  for (const [k, v] of Object.entries(props)) {
    if (k === 'title' || k === '$title') delete props[k];
    else if (typeof v !== 'string') { if (/^\$(set|set_once|initial_person_info)$/.test(k)) nettoyer(v as Properties); }
    else if (/^https?:\/\//.test(v)) props[k] = adresseAnonyme(v);
    else if (/pathname$/.test(k)) props[k] = cheminAnonyme(v);
  }
}

function charger(): Promise<PostHog | null> {
  if (!permise()) return Promise.resolve(null);
  return chargement ??= import('posthog-js/dist/module.no-external').then(({ default: posthog }) => {
    if (!permise()) { chargement = null; return null; } // accord retiré pendant le chargement
    posthog.init(POSTHOG_CLE, {
      api_host: POSTHOG_HOTE,
      ui_host: 'https://eu.posthog.com',
      persistence: 'cookie',
      cookie_expiration: 180,
      cross_subdomain_cookie: false,
      person_profiles: 'identified_only',
      // Seuls les événements écrits dans ce fichier partent : ni clics, ni textes affichés, ni enregistrement d'écran.
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: true,
      capture_performance: false,
      capture_heatmaps: false,
      capture_dead_clicks: false,
      capture_exceptions: false, // voir plus bas : erreurs filtrées ici
      disable_session_recording: true,
      disable_surveys: true,
      advanced_disable_flags: true,
      disable_external_dependency_loading: true,
      mask_personal_data_properties: true,
      before_send: (e) => {
        if (!e || lireChoix() !== 'oui') return null;
        nettoyer(e.properties);
        nettoyer(e.$set);
        nettoyer(e.$set_once);
        return e;
      },
    });
    client = posthog;
    return posthog;
  }).catch(() => { chargement = null; return null; }); // bloqueur de publicité, réseau coupé : sans conséquence
}
const envoyer = (nom: string, props?: Properties): void => { void charger().then((p) => p?.capture(nom, props)); };

// ---------- Ce qui est mesuré ----------
let derniere = '';
export function pageVue(pathname: string): void {
  if (!permise() || pathname === derniere) return;
  derniere = pathname;
  envoyer('$pageview', { $current_url: location.origin + pathname + location.search });
}

// Personne connectée : reconnue par son numéro de compte seulement.
export function identifier({ user, org }: MeResponse): void {
  if (!permise()) return;
  void charger().then((p) => {
    if (!p) return;
    if (user) p.identify(`compte-${user.id}`, org ? { offre: org.plan, role: org.role } : undefined);
    else if (p.get_distinct_id().startsWith('compte-')) p.reset(); // déconnexion, ou session expirée
  });
}

// Actions clés, reconnues à l'appel d'API qui a réussi.
const ACTIONS: [method: string, route: RegExp, nom: string][] = [
  ['POST', /^\/api\/auth\/signup$/, 'compte créé'],
  ['POST', /^\/api\/orgs$/, 'organisation créée'],
  ['POST', /^\/api\/org\/invitations$/, 'membre invité'],
  ['POST', /^\/api\/invitations\/[^/]+\/accept$/, 'invitation acceptée'],
  ['POST', /^\/api\/projects$/, 'projet créé'],
  ['POST', /^\/api\/projects\/\d+\/tickets$/, 'tickets créés'],
  ['POST', /^\/api\/projects\/\d+\/decisions$/, 'décision notée'],
  ['POST', /^\/api\/caps\/\d+\/close$/, 'cap clôturé'],
  ['POST', /^\/api\/org\/billing\/subscribe$/, 'offre choisie'],
  ['POST', /^\/api\/org\/billing\/confirm$/, 'paiement confirmé'],
  ['POST', /^\/api\/org\/billing\/cancel$/, 'abonnement résilié'],
];
export function actionReussie(method: string, url: string): void {
  if (!permise()) return;
  const action = ACTIONS.find(([m, route]) => m === method && route.test(url));
  if (action) envoyer(action[2]);
}

// Erreurs de l'interface. Les refus de l'API (saisie, droits) n'en sont pas, et ses pannes sont signalées par le serveur.
export function surveillerErreurs(): void {
  if (!MESURE_ACTIVE) return;
  const signaler = (e: unknown) => {
    if (!(e instanceof Error) || e.name === 'AbortError' || 'status' in e || !permise()) return;
    void charger().then((p) => p?.captureException(e));
  };
  window.addEventListener('error', (e) => signaler(e.error));
  window.addEventListener('unhandledrejection', (e) => signaler(e.reason));
}
