// Boîte d'envoi simulée (développement uniquement) et outils de test.
import { Fragment } from 'react';
import { api } from '../api';
import { ApiErrorPage, Layout } from '../Layout';
import { navigate } from '../router';
import { useSession } from '../session';
import type { Mail } from '../types';
import { Button, Loading, useLoad, useToast } from '../ui';
import { fmtDateTime } from '../util';

// Rend les liens cliquables (ils pointent vers cette même application).
function Linkified({ text }: { text: string }) {
  return <>{text.split(/(https?:\/\/\S+)/g).map((part, i) => (/^https?:\/\//.test(part)
    ? <a key={i} href={part.replace(/^https?:\/\/[^/]+/, '')}>{part}</a> : <Fragment key={i}>{part}</Fragment>))}</>;
}

export function DevMailsPage() {
  const { org } = useSession();
  const { toast } = useToast();
  const { data, error, reload } = useLoad(() => api<{ mails: Mail[] }>('GET', '/api/dev/mails'), []);
  if (error) return <ApiErrorPage error={error} />;
  return (
    <Layout active="mails">
      <div className="narrow stack">
        <h1>E-mails envoyés (développement)</h1>
        <p className="muted small">En production, ces e-mails partent par le serveur d'envoi configuré dans .env. Cette page n'existe qu'en développement.</p>
        <div className="row">
          <Button onClick={async () => { const r = await api<{ sent: number }>('POST', '/api/dev/daily-digest'); toast(`${r.sent} résumé(s) envoyé(s).`); reload(); }}>Envoyer le résumé quotidien</Button>
          {org && <Button onClick={async () => { if (confirm("Simuler la fin de l'essai pour cette organisation ?")) { await api('POST', '/api/dev/expire-trial'); navigate('/'); } }}>Simuler la fin de l'essai</Button>}
        </div>
        {!data ? <Loading /> : data.mails.length ? data.mails.map((m) => (
          <div key={m.id} className="card">
            <div className="small muted">{fmtDateTime(m.created_at)} · à {m.to_email}</div>
            <b>{m.subject}</b>
            <pre style={{ whiteSpace: 'pre-wrap', font: 'inherit', margin: '8px 0 0' }}><Linkified text={m.body} /></pre>
          </div>
        )) : <p>Aucun e-mail.</p>}
      </div>
    </Layout>
  );
}
