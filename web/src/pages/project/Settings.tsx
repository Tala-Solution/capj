// Réglages du projet : informations, jours ouvrés, colonnes, domaines, types, archivage, duplication, suppression.
import { useState } from 'react';
import { api } from '../../api';
import { navigate } from '../../router';
import { useSession } from '../../session';
import { Button, Field, Form, Modal, useToast, val } from '../../ui';
import { DatePicker } from '../../DatePicker';
import type { TabProps } from './ProjectPage';

const DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

export function SettingsTab({ board, reload, can }: TabProps) {
  const { toast, showError } = useToast();
  const { org } = useSession();
  const [deleting, setDeleting] = useState(false);
  const p = board.project;
  const id = p.id;
  // Appel suivi d'un rechargement ; l'erreur éventuelle s'affiche en notification.
  const act = (fn: () => Promise<unknown>) => async () => { try { await fn(); } catch (e) { showError(e); } await reload(); };

  const deleteDialog = deleting && (
    <Modal title="Supprimer le projet" onClose={() => setDeleting(false)}>
      <Form onSubmit={async (f) => {
        await api('DELETE', `/api/projects/${id}`, { confirm_name: val(f, 'confirm_name') });
        setDeleting(false);
        toast('Projet placé dans la corbeille.');
        navigate('/');
      }}>
        <p>Le projet partira 30 jours dans la corbeille, puis sera supprimé définitivement avec ses tickets et ses décisions.</p>
        <Field label={`Retapez « ${p.name} » pour confirmer`}><input name="confirm_name" autoComplete="off" /></Field>
        <Button type="submit" danger>Supprimer le projet</Button>
      </Form>
    </Modal>
  );

  if (p.archived) {
    return (
      <div className="card narrow stack">
        <h2>Projet archivé</h2>
        <p>Un projet archivé est en lecture seule et ne compte pas dans la limite de votre offre.</p>
        <div className="row">
          <Button primary disabled={org?.read_only} onClick={act(() => api('PATCH', `/api/projects/${id}`, { archived: false }))}>Désarchiver</Button>
          {can.admin && <Button danger onClick={() => setDeleting(true)}>Supprimer le projet</Button>}
        </div>
        {deleteDialog}
      </div>
    );
  }
  if (!can.write) return <div className="card">Lecture seule.</div>;

  const workdays = String(p.workdays).split(',').map(Number);
  const sorted = [...board.columns].sort((a, b) => a.position - b.position);
  const moveColumn = (i: number, dir: number) => act(async () => {
    const ids = sorted.map((c) => c.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    await api('PUT', `/api/projects/${id}/columns/order`, { ids });
  });
  const patchColumn = (cid: number, body: object) => act(() => api('PATCH', `/api/columns/${cid}`, body))();

  return (
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))' }}>
      <div className="card">
        <h2>Projet</h2>
        <Form onSubmit={async (f) => {
          const days = [...f.querySelectorAll<HTMLInputElement>('input[name=wd]:checked')].map((c) => c.value).join(',');
          if (!days) throw new Error('Choisissez au moins un jour ouvré.');
          await api('PATCH', `/api/projects/${id}`, {
            name: val(f, 'name'), description: val(f, 'description'), start_date: val(f, 'start_date'), target_date: val(f, 'target_date'),
            workdays: days, exclude_holidays: (f.elements.namedItem('exclude_holidays') as HTMLInputElement).checked, wip_per_person: Number(val(f, 'wip_per_person')),
          });
          toast('Projet enregistré.');
          await reload();
        }}>
          <Field label="Nom"><input name="name" defaultValue={p.name} /></Field>
          <Field label="Description"><textarea name="description" rows={2} defaultValue={p.description} /></Field>
          <div className="two">
            <Field label="Date de début"><DatePicker name="start_date" defaultValue={p.start_date} required /></Field>
            <Field label="Date cible" hint="L'engagement du projet. Un cap qui la dépasse déclenche une alerte."><DatePicker name="target_date" defaultValue={p.target_date} required min={p.start_date} /></Field>
          </div>
          <div className="two">
            <Field label="Fin prévue" hint="Date du dernier cap : elle se règle dans la frise des caps."><DatePicker value={board.caps.at(-1)?.target_date ?? p.target_date} disabled /></Field>
          </div>
          <fieldset className="field" style={{ border: 0, padding: 0 }}>
            <legend className="legende">Jours ouvrés</legend>
            <div className="row">{DAYS.map((d, i) => (
              <label key={d} className="check"><input type="checkbox" name="wd" value={i + 1} defaultChecked={workdays.includes(i + 1)} />{d}</label>
            ))}</div>
          </fieldset>
          <label className="check field"><input type="checkbox" name="exclude_holidays" defaultChecked={p.exclude_holidays} />Exclure les jours fériés français</label>
          <Field label="Limite « en cours » par personne" hint="Au-delà, une alerte s'affiche (jamais de blocage)."><input name="wip_per_person" type="number" min={1} max={20} defaultValue={p.wip_per_person} /></Field>
          <Button type="submit" primary>Enregistrer</Button>
        </Form>
      </div>

      <div className="card">
        <h2>Colonnes</h2>
        <div style={{ overflowX: 'auto' }}>
          <table className="list">
            <thead><tr><th>Nom</th><th>Limite</th><th>Périmètre</th><th>Repliée</th><th /></tr></thead>
            <tbody>{sorted.map((c, i) => (
              <tr key={c.id}>
                <td><input defaultValue={c.name} aria-label="Nom de la colonne" onBlur={(e) => { if (e.target.value !== c.name) void patchColumn(c.id, { name: e.target.value }); }} /></td>
                <td><input type="number" min={1} style={{ width: 70 }} defaultValue={c.wip_limit ?? ''} placeholder="—" aria-label={`Limite de la colonne ${c.name}`}
                  onBlur={(e) => { const v = e.target.value ? Number(e.target.value) : null; if (v !== c.wip_limit) void patchColumn(c.id, { wip_limit: v }); }} /></td>
                <td><input type="checkbox" checked={!!c.in_scope} aria-label={`${c.name} dans le périmètre`} onChange={(e) => { void patchColumn(c.id, { in_scope: e.target.checked }); }} /></td>
                <td><input type="checkbox" checked={!!c.folded} aria-label={`${c.name} repliée sous le tableau`} onChange={(e) => { void patchColumn(c.id, { folded: e.target.checked }); }} /></td>
                <td className="row" style={{ flexWrap: 'nowrap' }}>
                  <button type="button" className="icon" aria-label="Monter" disabled={i === 0} onClick={moveColumn(i, -1)}>↑</button>
                  <button type="button" className="icon" aria-label="Descendre" disabled={i === sorted.length - 1} onClick={moveColumn(i, 1)}>↓</button>
                  <button type="button" className="icon" aria-label={`Supprimer la colonne ${c.name}`} onClick={() => { if (confirm(`Supprimer la colonne « ${c.name} » ?`)) void act(() => api('DELETE', `/api/columns/${c.id}`))(); }}>🗑</button>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <Form className="row" style={{ marginTop: 10 }} onSubmit={async (f) => { await api('POST', `/api/projects/${id}/columns`, { name: val(f, 'name') }); f.reset(); await reload(); }}>
          <div style={{ flex: 1 }}><input name="name" placeholder="Nouvelle colonne" aria-label="Nom de la nouvelle colonne" /></div>
          <Button type="submit">Ajouter</Button>
        </Form>
      </div>

      <ListEditor title="Domaines" items={board.domains} base="/api/domains" createUrl={`/api/projects/${id}/domains`} reload={reload} />
      <ListEditor title="Types de tickets" items={board.types} base="/api/types" createUrl={`/api/projects/${id}/types`} reload={reload} />

      <div className="card">
        <h2>Actions</h2>
        <div className="row">
          <Button onClick={async () => {
            try {
              const r = await api<{ id: number }>('POST', `/api/projects/${id}/duplicate`, {});
              toast('Projet dupliqué (structure seule, sans tickets).');
              navigate(`/projets/${r.id}/reglages`);
            } catch (e) { showError(e); }
          }}>Dupliquer la structure</Button>
          <Button onClick={() => { if (confirm('Archiver ce projet ? Il passera en lecture seule.')) void act(() => api('PATCH', `/api/projects/${id}`, { archived: true }))(); }}>Archiver</Button>
          {can.admin && <Button danger onClick={() => setDeleting(true)}>Supprimer le projet</Button>}
        </div>
      </div>
      {deleteDialog}
    </div>
  );
}

// Liste renommable (domaines, types) avec ajout et suppression.
function ListEditor({ title, items, base, createUrl, reload }: {
  title: string; items: { id: number; name: string }[]; base: string; createUrl: string; reload: () => Promise<void>;
}) {
  const { showError } = useToast();
  return (
    <div className="card">
      <h2>{title}</h2>
      <ul style={{ padding: 0, listStyle: 'none' }}>{items.map((it) => (
        <li key={it.id} className="row" style={{ marginBottom: 6 }}>
          <input defaultValue={it.name} style={{ flex: 1, width: 'auto' }} aria-label={`Renommer ${it.name}`}
            onBlur={async (e) => { if (e.target.value !== it.name) { await api('PATCH', `${base}/${it.id}`, { name: e.target.value }).catch(showError); await reload(); } }} />
          <button type="button" className="icon" aria-label={`Supprimer ${it.name}`} onClick={async () => {
            if (!confirm(`Supprimer « ${it.name} » ? Les tickets concernés n'auront plus de valeur.`)) return;
            await api('DELETE', `${base}/${it.id}`).catch(showError);
            await reload();
          }}>🗑</button>
        </li>
      ))}</ul>
      <Form className="row" onSubmit={async (f) => { await api('POST', createUrl, { name: val(f, 'name') }); f.reset(); await reload(); }}>
        <div style={{ flex: 1 }}><input name="name" placeholder="Ajouter…" aria-label={`Ajouter à ${title}`} /></div>
        <Button type="submit">Ajouter</Button>
      </Form>
    </div>
  );
}
