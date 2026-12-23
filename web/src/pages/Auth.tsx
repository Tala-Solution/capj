// Pages publiques : connexion, inscription, mot de passe oublié, réinitialisation, invitation, bienvenue.
import { useState, type ReactNode } from 'react';
import { api } from '../api';
import { Link, navigate } from '../router';
import { useSession } from '../session';
import type { ProjectSummary } from '../types';
import { Button, Field, Form, Loading, Pastille, useLoad, useToast, val } from '../ui';

export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main id="main" className="auth">
      <div className="brand"><img src="/logo.svg" alt="" />CapJ</div>
      <div className="card">
        <Pastille>Gestion de projet</Pastille>
        <h1>{title}</h1>
        {children}
      </div>
    </main>
  );
}

// Les deux saisies du mot de passe doivent être identiques (contrôle côté navigateur).
function checkConfirm(form: HTMLFormElement, name: string, confirmName: string) {
  if (val(form, name) !== val(form, confirmName)) {
    (form.elements.namedItem(confirmName) as HTMLInputElement).focus();
    throw new Error('Les deux mots de passe ne sont pas identiques.');
  }
}
const fullWidth = { width: '100%', justifyContent: 'center' } as const;

export function Login({ params }: { params: URLSearchParams }) {
  return (
    <AuthShell title="Connexion">
      <Form onSubmit={async (f) => {
        await api('POST', '/api/auth/login', { email: val(f, 'email'), password: val(f, 'password') });
        navigate(params.get('suite') || '/');
      }}>
        <Field label="E-mail"><input name="email" type="email" autoComplete="email" required /></Field>
        <Field label="Mot de passe"><input name="password" type="password" autoComplete="current-password" required /></Field>
        <Button type="submit" primary style={fullWidth}>Se connecter</Button>
      </Form>
      <p className="small center"><Link href="/mot-de-passe-oublie">Mot de passe oublié ?</Link></p>
      <p className="small center">Pas encore de compte ? <Link href={`/inscription${location.search}`}>Commencer gratuitement</Link></p>
    </AuthShell>
  );
}

export function Signup({ params }: { params: URLSearchParams }) {
  return (
    <AuthShell title="Créer un compte">
      <p className="muted">Une date, un tableau, des décisions notées. Gratuit jusqu'à 5 membres et 3 projets, sans carte bancaire.</p>
      <Form onSubmit={async (f) => {
        checkConfirm(f, 'password', 'password_confirm');
        await api('POST', '/api/auth/signup', { name: val(f, 'name'), email: val(f, 'email'), password: val(f, 'password') });
        navigate(params.get('suite') || '/');
      }}>
        <Field label="Nom"><input name="name" autoComplete="name" required /></Field>
        <Field label="E-mail"><input name="email" type="email" autoComplete="email" defaultValue={params.get('email') || ''} /></Field>
        <Field label="Mot de passe" hint="8 caractères minimum."><input name="password" type="password" autoComplete="new-password" minLength={8} /></Field>
        <Field label="Confirmer le mot de passe"><input name="password_confirm" type="password" autoComplete="new-password" /></Field>
        <p className="small muted">En créant un compte, vous acceptez les <a href="/cgu" target="_blank" rel="noopener">conditions générales d'utilisation</a> et la <a href="/confidentialite" target="_blank" rel="noopener">politique de confidentialité</a>.</p>
        <Button type="submit" primary style={fullWidth}>Créer mon compte</Button>
      </Form>
      <p className="small center">Déjà inscrit ? <Link href={`/connexion${location.search}`}>Se connecter</Link></p>
    </AuthShell>
  );
}

export function Forgot() {
  const [sent, setSent] = useState(false);
  return (
    <AuthShell title="Mot de passe oublié">
      {sent && <div className="notice">Si un compte existe pour cette adresse, un lien valable 1 heure vient d'être envoyé.</div>}
      <Form onSubmit={async (f) => { await api('POST', '/api/auth/forgot', { email: val(f, 'email') }); setSent(true); }}>
        <Field label="E-mail"><input name="email" type="email" autoComplete="email" /></Field>
        <Button type="submit" primary>Recevoir un lien</Button>
      </Form>
      <p className="small center"><Link href="/connexion">Retour à la connexion</Link></p>
    </AuthShell>
  );
}

export function Reset({ token }: { token: string }) {
  const { toast } = useToast();
  return (
    <AuthShell title="Nouveau mot de passe">
      <Form onSubmit={async (f) => {
        checkConfirm(f, 'password', 'password_confirm');
        await api('POST', '/api/auth/reset', { token, password: val(f, 'password') });
        toast('Mot de passe modifié. Connectez-vous.');
        navigate('/connexion');
      }}>
        <Field label="Nouveau mot de passe" hint="8 caractères minimum."><input name="password" type="password" autoComplete="new-password" /></Field>
        <Field label="Confirmer le mot de passe"><input name="password_confirm" type="password" autoComplete="new-password" /></Field>
        <Button type="submit" primary>Enregistrer</Button>
      </Form>
    </AuthShell>
  );
}

interface InvitationInfo { org_name: string; email: string; role: string; has_account: boolean }
export function InvitationPage({ token }: { token: string }) {
  const { me, refresh } = useSession();
  const { data: inv, error } = useLoad(() => api<InvitationInfo>('GET', `/api/invitations/${encodeURIComponent(token)}`), [token]);
  if (error) return <AuthShell title="Invitation"><div className="error">{error.message}</div><p><Link href="/">Accueil</Link></p></AuthShell>;
  if (!inv) return <AuthShell title="Invitation"><Loading /></AuthShell>;
  const suite = `?suite=${encodeURIComponent(location.pathname + location.search)}&email=${encodeURIComponent(inv.email)}`;
  if (!me) {
    return (
      <AuthShell title={`Rejoindre « ${inv.org_name} »`}>
        <p>Vous êtes invité(e) comme {inv.role} avec l'adresse {inv.email}.</p>
        {inv.has_account
          ? <Link className="btn primary" href={`/connexion${suite}`}>Se connecter pour rejoindre</Link>
          : <Link className="btn primary" href={`/inscription${suite}`}>Créer mon compte</Link>}
      </AuthShell>
    );
  }
  const wrongAccount = me.email !== inv.email;
  return (
    <AuthShell title={`Rejoindre « ${inv.org_name} »`}>
      <p>Rôle : {inv.role}.</p>
      {wrongAccount && <div className="error">Cette invitation est destinée à {inv.email}, vous êtes connecté(e) avec {me.email}.</div>}
      <Form onSubmit={async () => {
        await api('POST', `/api/invitations/${encodeURIComponent(token)}/accept`);
        await refresh();
        // Parcours P2 : arrivée sur le projet, filtré sur « Mes tickets ».
        const { projects } = await api<{ projects: ProjectSummary[] }>('GET', '/api/projects');
        const first = projects.find((p) => !p.archived);
        navigate(first ? `/projets/${first.id}?mes=1` : '/');
      }}>
        <Button type="submit" primary disabled={wrongAccount}>Rejoindre l'équipe</Button>
      </Form>
    </AuthShell>
  );
}

export function Welcome() {
  return (
    <AuthShell title="Bienvenue 👋">
      <p className="muted">Commencez par nommer votre organisation (votre entreprise, association ou collectif).</p>
      <Form onSubmit={async (f) => { await api('POST', '/api/orgs', { name: val(f, 'name') }); navigate('/?nouveau=1'); }}>
        <Field label="Nom de l'organisation"><input name="name" placeholder="Ex. : TALA" /></Field>
        <Button type="submit" primary>Continuer</Button>
      </Form>
    </AuthShell>
  );
}
