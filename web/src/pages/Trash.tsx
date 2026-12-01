// Corbeille (admin) : projets supprimés depuis moins de 30 jours.
import { api } from '../api';
import { ApiErrorPage, Layout } from '../Layout';
import { Button, Loading, useLoad, useToast } from '../ui';
import { fmtTs } from '../util';

export function TrashPage() {
  const { toast, showError } = useToast();
  const { data, error, reload } = useLoad(() => api<{ projects: { id: number; name: string; purge_at: number }[] }>('GET', '/api/trash'), []);
  if (error) return <ApiErrorPage error={error} />;
  return (
    <Layout active="corbeille">
      <div className="narrow stack">
        <h1>Corbeille</h1>
        <p className="muted">Les projets supprimés y restent 30 jours, puis sont effacés définitivement.</p>
        {!data ? <Loading /> : data.projects.length ? (
          <div className="card"><table className="list"><tbody>{data.projects.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td className="small muted">Suppression définitive le {fmtTs(p.purge_at)}</td>
              <td><Button onClick={async () => { try { await api('POST', `/api/trash/${p.id}/restore`); toast('Projet restauré.'); reload(); } catch (e) { showError(e); } }}>Restaurer</Button></td>
            </tr>
          ))}</tbody></table></div>
        ) : <p>La corbeille est vide.</p>}
      </div>
    </Layout>
  );
}
