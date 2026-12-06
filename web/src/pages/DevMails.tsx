// Boîte d'envoi simulée (développement uniquement) et outils de test.
import { Fragment, useState } from 'react';
import { api } from '../api';
import { ApiErrorPage, Layout } from '../Layout';
import { navigate } from '../router';
import { useSession } from '../session';
import type { Mail } from '../types';
import { useDialogs, Button, Field, Form, Loading, useLoad, useToast, val } from '../ui';
import { fmtDateTime } from '../util';

// Rend les liens cliquables (ils pointent vers cette même application).
function Linkified({ text }: { text: string }) {
  return <>{text.split(/(https?:\/\/\S+)/g).map((part, i) => (/^https?:\/\//.test(part)
    ? <a key={i} href={part.replace(/^https?:\/\/[^/]+/, '')}>{part}</a> : <Fragment key={i}>{part}</Fragment>))}</>;
}

export function DevMailsPage() {
  const { org, me } = useSession();
  const [test, setTest] = useState<{ ok: boolean; step?: string; error?: string; from?: string; to?: string } | null>(null);
  const { toast } = useToast();
  const { confirm } = useDialogs();
  const { data, error, reload } = useLoad(() => api<{ mails: Mail[] }>('GET', '/api/dev/mails'), []);
  if (error) return <ApiErrorPage error={error} />;
  return (
    <Layout active="mails">
      <div className="narrow stack">
        <h1>E-mails envoyés (développement)</h1>
        <p className="muted small">En production, ces e-mails partent par le serveur d'envoi configuré dans .env. Cette page n'existe qu'en développement.</p>
        <div className="row">
          <Button onClick={async () => { const r = await api<{ sent: number }>('POST', '/api/dev/daily-digest'); toast(`${r.sent} résumé(s) envoyé(s).`); reload(); }}>Envoyer le résumé quotidien</Button>
          {org && <Button onClick={async () => { if (await confirm({ title: "Simuler l'ancienne fin d'essai ?", message: "L'organisation passera en lecture seule.", confirmLabel: 'Simuler' })) { await api('POST', '/api/dev/expire-trial'); navigate('/'); } }}>Simuler la fin de l'essai</Button>}
        </div>
        <div className="card stack">
          <h2 style={{ margin: 0 }}>Tester l'envoi réel</h2>
          <Form onSubmit={async (f) => { setTest(null); setTest(await api('POST', '/api/dev/smtp-test', { to: val(f, 'to') })); reload(); }}>
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <div style={{ flex: 1 }}><Field label="Envoyer un e-mail de test à"><input name="to" type="email" defaultValue={me?.email ?? ''} required /></Field></div>
              <Button type="submit" primary noArrow>Tester</Button>
            </div>
          </Form>
          {test && (test.ok
            ? <p className="notice small" style={{ margin: 0 }}>✅ Connexion et envoi réussis, de {test.from} à {test.to}. Si l'e-mail n'arrive pas, regardez les indésirables : il faudra configurer SPF et DKIM sur le domaine d'envoi.</p>
            : <p className="error small" style={{ margin: 0 }}>❌ Échec à l'étape « {test.step} » : {test.error}</p>)}
        </div>
        {!data ? <Loading /> : data.mails.length ? data.mails.map((m) => (
          <div key={m.id} className="card">
            <div className="small muted">
              {fmtDateTime(m.created_at)} · à {m.to_email} ·{' '}
              <span className={`pill${m.status === 'échec' ? ' warn' : m.status === 'envoyé' ? ' accent' : ''}`}>{m.status}</span>
            </div>
            {m.error && <p className="error small" style={{ margin: '6px 0' }}>{m.error}</p>}
            <b>{m.subject}</b>
            <pre style={{ whiteSpace: 'pre-wrap', font: 'inherit', margin: '8px 0 0' }}><Linkified text={m.body} /></pre>
          </div>
        )) : <p>Aucun e-mail.</p>}
      </div>
    </Layout>
  );
}
