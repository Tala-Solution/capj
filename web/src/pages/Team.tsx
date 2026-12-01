// Équipe : membres et rôles, invitations, organisation (nom, logo, export RGPD, suppression).
import { useState } from 'react';
import { api, ApiError } from '../api';
import { ApiErrorPage, Layout } from '../Layout';
import { navigate } from '../router';
import { useOrgSession } from '../session';
import type { OrgDetails } from '../types';
import { Avatar, Button, Field, Form, Loading, Modal, Pastille, useLoad, useToast, val } from '../ui';
import { fmtDate, fmtDateTime, fmtTs } from '../util';

export function TeamPage() {
  const { me, org: current, refresh } = useOrgSession();
  const { toast, showError } = useToast();
  const { data: r, error, reload } = useLoad(() => api<OrgDetails>('GET', '/api/org'), []);
  const [deletingOrg, setDeletingOrg] = useState(false);
  if (error) return <ApiErrorPage error={error} />;
  if (!r) return <Layout active="equipe"><Loading /></Layout>;
  const isAdmin = r.role === 'admin';
  const ro = r.org.read_only;

  const changeRole = async (uid: number, role: string) => {
    try { await api('PATCH', `/api/org/members/${uid}`, { role }); toast('Rôle modifié.'); } catch (e) { showError(e); }
    reload();
  };
  const removeMember = async (uid: number, name: string) => {
    if (!confirm(`Retirer ${name} de l'organisation ? Ses tickets passeront « Non assigné ».`)) return;
    try { await api('DELETE', `/api/org/members/${uid}`); toast(`${name} a été retiré(e).`); } catch (e) { showError(e); }
    if (uid === me.id) navigate('/'); else reload();
  };

  return (
    <Layout active="equipe">
      <div className="stack">
        <div><Pastille>{current.name}</Pastille><h1>Équipe</h1></div>
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="list">
            <thead><tr><th>Membre</th><th>Rôle</th><th>Arrivée</th><th>Dernier accès</th><th /></tr></thead>
            <tbody>{r.members.map((m) => (
              <tr key={m.id}>
                <td><div className="row"><Avatar name={m.name} colorKey={m.id} /><div><div>{m.name}{m.id === me.id ? ' (vous)' : ''}</div><div className="small muted">{m.email}</div></div></div></td>
                <td>{isAdmin && !ro ? (
                  <select aria-label={`Rôle de ${m.name}`} style={{ width: 'auto' }} value={m.role} onChange={(e) => changeRole(m.id, e.target.value)}>
                    <option value="admin">admin</option><option value="collaborateur">collaborateur</option>
                  </select>
                ) : m.role}</td>
                <td className="small">{fmtDate(m.joined_at)}</td>
                <td className="small">{m.last_access ? fmtDateTime(m.last_access) : '—'}</td>
                <td>{isAdmin && !ro && <Button ghost small onClick={() => removeMember(m.id, m.name)}>Retirer</Button>}</td>
              </tr>
            ))}</tbody>
          </table>
          <p className="small muted">Admin : peut tout faire. Collaborateur : tout sauf supprimer un projet, gérer les membres et supprimer les tickets des autres.</p>
        </div>

        {isAdmin && !ro && (
          <div className="card">
            <h2>Inviter un membre</h2>
            <p className="small muted">Offre {r.plan.label} : {r.usage.members + r.usage.pending} / {r.plan.members} membres (invitations en attente comprises).</p>
            <Form onSubmit={async (f) => {
              try { await api('POST', '/api/org/invitations', { email: val(f, 'email'), role: val(f, 'role') }); }
              catch (e) {
                if (e instanceof ApiError && e.code === 'PLAN_LIMIT') { toast(e.message, { kind: 'warn', action: { label: 'Voir les offres', run: () => navigate('/abonnement') }, duration: 9000 }); return; }
                throw e;
              }
              toast('Invitation envoyée (valable 7 jours).');
              f.reset();
              reload();
            }}>
              <div className="two">
                <Field label="E-mail"><input name="email" type="email" /></Field>
                <Field label="Rôle"><select name="role"><option value="collaborateur">Collaborateur</option><option value="admin">Admin</option></select></Field>
              </div>
              <Button type="submit" primary>Envoyer l'invitation</Button>
            </Form>
            {r.invitations.length > 0 && (
              <div>
                <h3 style={{ marginTop: 16 }}>Invitations en attente</h3>
                <table className="list"><tbody>{r.invitations.map((i) => (
                  <tr key={i.id}>
                    <td>{i.email}</td><td className="small">{i.role}</td>
                    <td className="small muted">{i.expires_at < Date.now() ? 'Expirée' : `Expire le ${fmtTs(i.expires_at)}`}</td>
                    <td className="row">
                      <Button small onClick={async () => { await api('POST', `/api/org/invitations/${i.id}/resend`).catch(showError); toast('Invitation renvoyée.'); reload(); }}>Renvoyer</Button>
                      <Button ghost small onClick={async () => { await api('DELETE', `/api/org/invitations/${i.id}`).catch(showError); reload(); }}>Annuler</Button>
                    </td>
                  </tr>
                ))}</tbody></table>
              </div>
            )}
          </div>
        )}

        {isAdmin && (
          <div className="card">
            <h2>Organisation</h2>
            {ro ? <p>{r.org.name}</p> : (
              <Form onSubmit={async (f) => {
                const file = (f.elements.namedItem('logo') as HTMLInputElement).files?.[0];
                const body: { name: string; logo?: string } = { name: val(f, 'name') };
                if (file) body.logo = await new Promise<string>((res, rej) => { const rd = new FileReader(); rd.onload = () => res(String(rd.result)); rd.onerror = rej; rd.readAsDataURL(file); });
                await api('PATCH', '/api/org', body);
                toast('Organisation enregistrée.');
                await refresh();
                reload();
              }}>
                <Field label="Nom"><input name="name" defaultValue={r.org.name} /></Field>
                <Field label="Logo (PNG, JPEG, SVG ou WebP, 200 Ko max.)"><input name="logo" type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" /></Field>
                {r.org.logo && <img src={r.org.logo} alt="Logo actuel" style={{ maxHeight: 48, display: 'block', marginBottom: 10 }} />}
                <Button type="submit" primary>Enregistrer</Button>
              </Form>
            )}
            <h3 style={{ marginTop: 16 }}>Vos données</h3>
            <p className="small muted">Export complet (JSON) de tous les projets, tickets, historiques et décisions de l'organisation.</p>
            <a className="btn" href="/api/org/export" download>Exporter les données</a>
            <h3 style={{ marginTop: 16, color: 'var(--danger)' }}>Zone sensible</h3>
            <Button danger onClick={() => setDeletingOrg(true)}>Supprimer l'organisation</Button>
          </div>
        )}
      </div>
      {deletingOrg && (
        <Modal title="Supprimer l'organisation" onClose={() => setDeletingOrg(false)}>
          <Form onSubmit={async (f) => { await api('DELETE', '/api/org', { confirm_name: val(f, 'confirm_name') }); setDeletingOrg(false); navigate('/'); }}>
            <p>Toutes les données de l'organisation seront supprimées définitivement. Pensez à les exporter avant.</p>
            <Field label={`Retapez « ${r.org.name} » pour confirmer`}><input name="confirm_name" autoComplete="off" /></Field>
            <Button type="submit" danger>Supprimer définitivement</Button>
          </Form>
        </Modal>
      )}
    </Layout>
  );
}
