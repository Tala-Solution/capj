// Application : charge la session, applique le thème, choisit la page selon l'adresse.
import { useCallback, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { api } from './api';
import { Layout, NotFound } from './Layout';
import { ecranOuvert } from './mesure';
import { navigate, useLocation } from './router';
import { SessionContext, type Session } from './session';
import type { MeResponse } from './types';
import { useToast } from './ui';
import { Forgot, InvitationPage, Login, Reset, Signup, Welcome } from './pages/Auth';
import { ProjectsPage } from './pages/Projects';
import { ProjectPage, type ProjectTab } from './pages/project/ProjectPage';
import { TeamPage } from './pages/Team';
import { BillingPage } from './pages/Billing';
import { ProfilePage } from './pages/Profile';
import { AuthorizePage } from './pages/Connector';
import { TrashPage } from './pages/Trash';
import { ConsolePage, ONGLETS } from './pages/Console';
import { DevMailsPage } from './pages/DevMails';
import { Landing } from './pages/Landing';
import { Cgu, Confidentialite, MentionsLegales } from './pages/Legal';
import { AlternativeTrello, APropos, GestionProjetClaude, LogicielGestionProjet, TableauKanban, Tarifs } from './pages/contenu/Produit';
import { CalculJoursOuvres, JournalDecisions, KpiProjet, RetardProjet, Retroplanning } from './pages/contenu/Outils';

const PUBLIC = ['/connexion', '/inscription', '/mot-de-passe-oublie', '/reinitialiser', '/invitation'];
// Pages de contenu : les mêmes pour tous, connecté ou non, sans redirection ni attente de la session.
// Chacune a son titre et sa description dans seo.ts.
const CONTENU: Record<string, ComponentType> = {
  '/logiciel-gestion-projet': LogicielGestionProjet,
  '/tableau-kanban-en-ligne': TableauKanban,
  '/gestion-projet-claude': GestionProjetClaude,
  '/alternative-trello': AlternativeTrello,
  '/tarifs': Tarifs,
  '/calcul-jours-ouvres': CalculJoursOuvres,
  '/retroplanning': Retroplanning,
  '/journal-des-decisions': JournalDecisions,
  '/retard-projet': RetardProjet,
  '/kpi-gestion-de-projet': KpiProjet,
  '/a-propos': APropos,
  '/mentions-legales': MentionsLegales,
  '/cgu': Cgu,
  '/confidentialite': Confidentialite,
};
const VISITEUR: Omit<Session, 'refresh'> = { me: null, org: null, orgs: [], dev: false, proprietaire: false };
const TABS: ProjectTab[] = ['tableau', 'pilotage', 'decisions', 'regles', 'reglages'];

// prepare : la page est déjà dans le HTML reçu (scripts/prerender.ts). On part d'un visiteur non connecté
// pour la garder affichée pendant la lecture de la session.
export function App({ prepare = false }: { prepare?: boolean }) {
  const loc = useLocation();
  const { toast } = useToast();
  const [session, setSession] = useState<Omit<Session, 'refresh'> | null>(prepare ? VISITEUR : null);
  const [loadedKey, setLoadedKey] = useState(-1); // page pour laquelle la session a été lue
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await api<MeResponse>('GET', '/api/me');
    setSession({ me: r.user, org: r.org ?? null, orgs: r.orgs ?? [], dev: !!r.dev, proprietaire: !!r.proprietaire });
    // Thème clair par défaut (pages publiques comprises).
    document.documentElement.dataset.theme = r.user?.theme || 'clair';
  }, []);

  // La session est relue à chaque changement de page (droits, organisation, e-mail confirmé…).
  useEffect(() => {
    const k = loc.key;
    load().then(() => setLoadedKey(k), (e: Error) => setError(e.message));
  }, [loc.key, load]);

  // Court délai : une page qui redirige aussitôt n'est pas un écran consulté.
  useEffect(() => {
    const t = setTimeout(() => ecranOuvert(loc.pathname), 300);
    return () => clearTimeout(t);
  }, [loc.pathname]);

  // Messages de retour après le lien de confirmation d'e-mail.
  useEffect(() => {
    const v = loc.search.get('verified');
    if (v === '1') toast('Adresse e-mail confirmée. Merci !');
    if (v === '0') toast('Lien de confirmation invalide ou déjà utilisé.', { kind: 'err' });
    if (v) navigate(loc.pathname, true);
  }, [loc.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const Contenu = Object.hasOwn(CONTENU, loc.pathname) ? CONTENU[loc.pathname] : null;
  if (Contenu) return <Contenu key={loc.pathname} />;
  // L'accueil préparé reste lisible même si l'API ne répond pas (les moteurs de recherche n'y ont pas accès).
  if (error && !(prepare && loc.pathname === '/' && !session?.me)) return <main id="main"><div className="error">{error}</div></main>;
  if (!session) return null;

  const path = loc.pathname;
  const { me, org, dev, proprietaire } = session;
  const ongletConsole = proprietaire ? ONGLETS.find(([k]) => path === `/console/${k}`)?.[0] : undefined;
  // Redirections : connexion requise, déjà connecté, organisation à créer.
  let redirect: string | null = null;
  // Visiteur non connecté : la page vitrine sur « / », la connexion ailleurs.
  if (!me && path !== '/' && !PUBLIC.includes(path)) redirect = `/connexion?suite=${encodeURIComponent(path + location.search)}`;
  else if (me && ['/connexion', '/inscription'].includes(path)) redirect = '/';
  // Compte propriétaire de CapJ : la console et son profil, rien de l'application cliente.
  else if (proprietaire) redirect = ongletConsole || path === '/profil' || path.startsWith('/dev') ? null : '/console/supervision';
  else if (me && !org && !['/bienvenue', '/invitation', '/profil', '/autoriser'].includes(path) && !path.startsWith('/dev')) redirect = '/bienvenue';
  if (redirect) {
    // On ne redirige qu'avec une session à jour (sinon : attente de la relecture en cours).
    if (loadedKey === loc.key) queueMicrotask(() => navigate(redirect!, true));
    return null;
  }

  const ctx: Session = { ...session, refresh: load };
  let page: ReactNode;
  let m: RegExpMatchArray | null;
  if (path === '/connexion') page = <Login params={loc.search} />;
  else if (path === '/inscription') page = <Signup params={loc.search} />;
  else if (path === '/mot-de-passe-oublie') page = <Forgot />;
  else if (path === '/reinitialiser') page = <Reset token={loc.search.get('token') || ''} />;
  else if (path === '/invitation') page = <InvitationPage token={loc.search.get('token') || ''} />;
  else if (path === '/autoriser') page = <AuthorizePage params={loc.search} />;
  else if (path === '/bienvenue') page = <Welcome />;
  else if (path === '/') page = me ? <ProjectsPage key={loc.key} /> : <Landing />;
  else if ((m = path.match(/^\/projets\/(\d+)(?:\/(\w+))?$/)) && TABS.includes((m[2] || 'tableau') as ProjectTab)) {
    page = <ProjectPage key={m[1]} id={Number(m[1])} tab={(m[2] || 'tableau') as ProjectTab} params={loc.search} />;
  } else if (path === '/equipe') page = <TeamPage key={loc.key} />;
  else if (path === '/abonnement') {
    page = org?.role === 'admin' ? <BillingPage key={loc.key} /> : (
      <Layout><div className="card narrow center stack"><h1>Abonnement</h1><p>L'abonnement et la facturation sont gérés par les admins de votre organisation.</p><a href="/" onClick={(e) => { e.preventDefault(); navigate('/'); }}>Retour aux projets</a></div></Layout>
    );
  } else if (path === '/profil') page = <ProfilePage />;
  else if (path === '/corbeille') page = <TrashPage key={loc.key} />;
  else if (ongletConsole) page = <ConsolePage onglet={ongletConsole} />;
  else if (path === '/dev/mails' && dev) page = <DevMailsPage key={loc.key} />;
  else page = <NotFound />;

  return <SessionContext.Provider value={ctx}>{page}</SessionContext.Provider>;
}
