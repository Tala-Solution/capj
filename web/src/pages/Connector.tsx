// Connecteur MCP (Claude, ChatGPT) : page d'autorisation (/autoriser) et carte « Claude et ChatGPT » de la page Profil.
import { useState } from 'react';
import { api } from '../api';
import { useSession } from '../session';
import type { Connectors } from '../types';
import { Button, Loading, useDialogs, useLoad, useToast } from '../ui';
import { fmtTs } from '../util';
import { AuthShell } from './Auth';

const EDITEURS = { Claude: 'Anthropic', ChatGPT: 'OpenAI' };
interface RequestInfo { assistant: keyof typeof EDITEURS; client_name: string; redirect_host: string; local: boolean }
export function AuthorizePage({ params }: { params: URLSearchParams }) {
  const { me } = useSession();
  const { showError } = useToast();
  const [busy, setBusy] = useState(false);
  const { data: r, error } = useLoad(() => api<RequestInfo>('GET', `/api/oauth/request?${params}`), [params.toString()]);
  if (error) return <AuthShell title="Connexion impossible"><div className="error" role="alert">{error.message}</div></AuthShell>;
  if (!r || !me) return <AuthShell title="Autoriser l'accès"><Loading /></AuthShell>;
  const answer = async (accept: boolean) => {
    setBusy(true);
    try {
      const { redirect } = await api<{ redirect: string }>('POST', '/api/oauth/authorize', { ...Object.fromEntries(params), accept });
      window.location.assign(redirect);
    } catch (e) { showError(e); setBusy(false); }
  };
  return (
    <AuthShell title={`Connecter ${r.assistant} à CapJ`}>
      <p>L'application « {r.client_name} » demande l'accès au compte de <strong>{me.name}</strong> ({me.email}).</p>
      <p>Elle pourra, en votre nom et avec vos droits :</p>
      <ul>
        <li>lire vos projets, leurs tickets, commentaires et historiques ;</li>
        <li>créer, modifier, déplacer, commenter et supprimer des tickets.</li>
      </ul>
      <p className="small muted">Les contenus lus sont transmis à {r.assistant} ({EDITEURS[r.assistant]}). Vous pouvez couper l'accès à tout moment dans « Mon profil ».</p>
      <p className="small">Retour vers : <strong>{r.redirect_host}</strong></p>
      {r.local && <div className="notice small">Cette demande vient d'un programme de votre ordinateur. N'autorisez que si vous venez de lancer la connexion vous-même.</div>}
      <div className="row" style={{ marginTop: 16 }}>
        <Button primary noArrow disabled={busy} onClick={() => answer(true)}>Autoriser</Button>
        <Button ghost disabled={busy} onClick={() => answer(false)}>Refuser</Button>
      </div>
    </AuthShell>
  );
}

export function ConnectorCard() {
  const { toast, showError } = useToast();
  const { confirm } = useDialogs();
  const { data, error, reload } = useLoad(() => api<Connectors>('GET', '/api/connectors'), []);
  const copy = async (url: string) => {
    try { await navigator.clipboard.writeText(url); toast('Adresse copiée.'); } catch { toast("Copie impossible : sélectionnez l'adresse.", { kind: 'err' }); }
  };
  const revoke = async (id: number) => {
    if (!(await confirm({ title: 'Couper cette connexion ?', message: "L'assistant n'aura plus accès à vos projets par cette connexion.", confirmLabel: 'Couper', danger: true }))) return;
    try { await api('DELETE', `/api/connectors/${id}`); toast('Connexion coupée.'); } catch (e) { showError(e); }
    reload();
  };
  return (
    <div className="card" id="claude">
      <h2>Claude et ChatGPT</h2>
      <p className="muted">Gérez vos tickets en discutant avec votre assistant. Dans Claude, ouvrez Paramètres › Connecteurs et ajoutez un connecteur personnalisé. Dans ChatGPT, sur le web, ouvrez Plugins, puis « + », et ajoutez un serveur MCP personnalisé. Collez-y cette adresse :</p>
      {error && <div className="error" role="alert">{error.message}</div>}
      {!data && !error && <Loading />}
      {data && (
        <>
          <div className="row">
            <input readOnly aria-label="Adresse du connecteur" value={data.url} onFocus={(e) => e.target.select()} style={{ flex: 1 }} />
            <Button onClick={() => copy(data.url)}>Copier</Button>
          </div>
          {data.connectors.length > 0 && (
            <table className="list" style={{ marginTop: 16 }}>
              <thead><tr><th>Connexion</th><th>Autorisée le</th><th>Dernière utilisation</th><th /></tr></thead>
              <tbody>{data.connectors.map((c) => (
                <tr key={c.id}>
                  <td>{c.client_name}</td><td className="small">{fmtTs(c.created_at)}</td><td className="small">{c.last_used_at ? fmtTs(c.last_used_at) : '—'}</td>
                  <td><Button ghost small className="lien-danger" onClick={() => revoke(c.id)}>Couper</Button></td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </>
      )}
    </div>
  );
}
