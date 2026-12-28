// Mise en page commune : barre du haut, menu, bandeaux (e-mail à confirmer, essai, lecture seule).
import { useEffect, useRef, type ReactNode } from 'react';
import { api, ApiError } from './api';
import { ONGLETS, type OngletConsole } from './pages/Console';
import { Link, navigate } from './router';
import { useSession } from './session';
import { Avatar, Button, useToast } from './ui';

export type Section = 'projets' | 'equipe' | 'abonnement' | 'corbeille' | OngletConsole | 'mails' | 'profil' | '';

// wide : la page occupe toute la largeur de l'écran (page projet), sans la largeur maximale habituelle.
export function Layout({ active = '', wide = false, children }: { active?: Section; wide?: boolean; children: ReactNode }) {
  const { me, org, orgs, proprietaire } = useSession();
  const { toast } = useToast();
  const isAdmin = org?.role === 'admin';
  // La barre reste fixée en haut ; sa hauteur réelle (elle passe sur deux lignes sur petit écran) est publiée
  // dans --topbar-h pour placer ce qui colle sous elle (panneau du ticket).
  const barre = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = barre.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--topbar-h', `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const NavLink = ({ href, label, k }: { href: string; label: string; k: Section }) => (
    <Link href={href} className={active === k ? 'active' : ''} aria-current={active === k ? 'page' : undefined}>{label}</Link>
  );

  const switchOrg = async (value: string) => {
    if (value === 'new') return navigate('/bienvenue');
    await api('POST', `/api/orgs/${value}/switch`);
    navigate('/');
  };

  const banners: ReactNode[] = [];
  if (me && !me.email_verified) {
    banners.push(
      <div key="verif" className="notice row">
        Confirmez votre adresse e-mail pour créer des projets.
        <Button small onClick={async () => { await api('POST', '/api/auth/resend-verification'); toast('E-mail de confirmation renvoyé.'); }}>Renvoyer le lien</Button>
      </div>,
    );
  }
  if (proprietaire) {
    // Rien n'est supprimé : le compte reste membre, mais ses projets ne s'ouvrent plus depuis ce compte.
    if (orgs.length) banners.push(<div key="membre" className="notice">Ce compte est aussi membre de {orgs.map((o) => o.name).join(', ')}. Ses projets sont conservés, mais ils ne s'ouvrent pas depuis un compte propriétaire.</div>);
  } else if (org?.read_only) {
    banners.push(
      <div key="ro" className="banner-warn row">
        L'organisation est en lecture seule. Vos données sont conservées.
        {isAdmin ? <Link className="btn primary" href="/abonnement">Choisir une offre</Link> : <span>Contactez un admin.</span>}
      </div>,
    );
  } else if (org?.sub_status === 'trial' && isAdmin) {
    const days = Math.max(0, Math.ceil((org.trial_ends_at - Date.now()) / 86400000));
    if (days <= 7) banners.push(<div key="essai" className="notice row">Essai gratuit : {days} jour{days > 1 ? 's' : ''} restant{days > 1 ? 's' : ''}. <Link href="/abonnement">Voir les offres</Link></div>);
  }

  return (
    <div>
      <header className="topbar" ref={barre}>
        <Link className="brand" href="/"><img src="/logo.svg" alt="" />CapJ</Link>
        {proprietaire ? <span className="pill accent">Console</span> : orgs.length > 1 ? (
          <select aria-label="Changer d'organisation" style={{ width: 'auto' }} value={org?.id ?? ''} onChange={(e) => switchOrg(e.target.value)}>
            {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            <option value="new">+ Nouvelle organisation</option>
          </select>
        ) : <span className="muted small">{org?.name ?? ''}</span>}
        {proprietaire ? (
          <nav className="nav" aria-label="Console">{ONGLETS.map(([k, nom]) => <NavLink key={k} href={`/console/${k}`} label={nom} k={k} />)}</nav>
        ) : org && (
          <nav className="nav" aria-label="Navigation principale">
            <NavLink href="/" label="Projets" k="projets" />
            <NavLink href="/equipe" label="Équipe" k="equipe" />
            {isAdmin && <NavLink href="/abonnement" label="Abonnement" k="abonnement" />}
            {isAdmin && <NavLink href="/corbeille" label="Corbeille" k="corbeille" />}
          </nav>
        )}
        <span className="spacer" />
        <Link href="/profil" className="row" style={{ textDecoration: 'none', color: 'inherit' }} title="Mon profil">
          <Avatar name={me?.name} colorKey={me?.id} /><span className="small">{me?.name}</span>
        </Link>
        <Button ghost small onClick={async () => {
          await api('POST', '/api/auth/logout');
          // Retour à la page d'accueil, rechargée entièrement : plus rien de la session précédente en mémoire.
          window.location.assign('/');
        }}>Déconnexion</Button>
      </header>
      <main id="main" className={wide ? 'wide' : undefined}>
        {banners.length > 0 && <div className="stack" style={{ marginBottom: 14 }}>{banners}</div>}
        {children}
      </main>
    </div>
  );
}

// Page d'erreur simple dans la mise en page.
export function NotFound({ message = "Cette page n'existe pas." }: { message?: string }) {
  return (
    <Layout>
      <div className="card narrow center"><h1>Introuvable</h1><p>{message}</p><Link href="/">Retour à l'accueil</Link></div>
    </Layout>
  );
}

// Erreur d'API affichée dans la mise en page (projet introuvable, accès refusé…).
export function ApiErrorPage({ error }: { error: Error }) {
  if (error instanceof ApiError && [403, 404].includes(error.status)) return <NotFound message={error.message} />;
  return <Layout><div className="error">{error.message}</div></Layout>;
}
