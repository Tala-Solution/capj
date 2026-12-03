// Application : charge la session, applique le thème, choisit la page selon l'adresse.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import { Layout, NotFound } from './Layout';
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
import { TrashPage } from './pages/Trash';
import { FeedbackPage } from './pages/Feedback';
import { DevMailsPage } from './pages/DevMails';
import { Landing } from './pages/Landing';
import { Cgu, Confidentialite, MentionsLegales } from './pages/Legal';

const PUBLIC = ['/connexion', '/inscription', '/mot-de-passe-oublie', '/reinitialiser', '/invitation'];
// Pages légales : accessibles à tous, connecté ou non, sans redirection.
const LEGAL = ['/mentions-legales', '/cgu', '/confidentialite'];
const TABS: ProjectTab[] = ['tableau', 'pilotage', 'decisions', 'regles', 'reglages'];

export function App() {
  const loc = useLocation();
  const { toast } = useToast();
  const [session, setSession] = useState<Omit<Session, 'refresh'> | null>(null);
  const [loadedKey, setLoadedKey] = useState(-1); // page pour laquelle la session a été lue
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await api<MeResponse>('GET', '/api/me');
    setSession({ me: r.user, org: r.org ?? null, orgs: r.orgs ?? [], dev: !!r.dev, productAdmin: !!r.is_product_admin });
    // Thème clair par défaut (pages publiques comprises).
    document.documentElement.dataset.theme = r.user?.theme || 'clair';
  }, []);

  // La session est relue à chaque changement de page (droits, organisation, e-mail confirmé…).
  useEffect(() => {
    const k = loc.key;
    load().then(() => setLoadedKey(k), (e: Error) => setError(e.message));
  }, [loc.key, load]);

  // Messages de retour après le lien de confirmation d'e-mail.
  useEffect(() => {
    const v = loc.search.get('verified');
    if (v === '1') toast('Adresse e-mail confirmée. Merci !');
    if (v === '0') toast('Lien de confirmation invalide ou déjà utilisé.', { kind: 'err' });
    if (v) navigate(loc.pathname, true);
  }, [loc.key]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <main id="main"><div className="error">{error}</div></main>;
  if (!session) return null;

  const path = loc.pathname;
  const { me, org, dev } = session;
  // Redirections : connexion requise, déjà connecté, organisation à créer.
  let redirect: string | null = null;
  // Visiteur non connecté : la page vitrine sur « / », la connexion ailleurs.
  if (LEGAL.includes(path)) redirect = null;
  else if (!me && path !== '/' && !PUBLIC.includes(path)) redirect = `/connexion?suite=${encodeURIComponent(path + location.search)}`;
  else if (me && ['/connexion', '/inscription'].includes(path)) redirect = '/';
  else if (me && !org && !['/bienvenue', '/invitation', '/profil', '/retours'].includes(path) && !path.startsWith('/dev')) redirect = '/bienvenue';
  if (redirect) {
    // On ne redirige qu'avec une session à jour (sinon : attente de la relecture en cours).
    if (loadedKey === loc.key) queueMicrotask(() => navigate(redirect!, true));
    return null;
  }

  const ctx: Session = { ...session, refresh: load };
  let page: ReactNode;
  let m: RegExpMatchArray | null;
  if (path === '/mentions-legales') page = <MentionsLegales />;
  else if (path === '/cgu') page = <Cgu />;
  else if (path === '/confidentialite') page = <Confidentialite />;
  else if (path === '/connexion') page = <Login params={loc.search} />;
  else if (path === '/inscription') page = <Signup params={loc.search} />;
  else if (path === '/mot-de-passe-oublie') page = <Forgot />;
  else if (path === '/reinitialiser') page = <Reset token={loc.search.get('token') || ''} />;
  else if (path === '/invitation') page = <InvitationPage token={loc.search.get('token') || ''} />;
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
  else if (path === '/retours') page = <FeedbackPage />;
  else if (path === '/dev/mails' && dev) page = <DevMailsPage key={loc.key} />;
  else page = <NotFound />;

  return <SessionContext.Provider value={ctx}>{page}</SessionContext.Provider>;
}
