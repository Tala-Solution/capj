// Réglages du projet : informations, colonnes, domaines, types, archivage, duplication, suppression.
// Chaque réglage a une info-bulle d'aide (composant Aide). Jours ouvrés et jours fériés : valeurs par défaut,
// plus réglables ici (lundi-vendredi, jours fériés français exclus).
import { useState } from 'react';
import { api } from '../../api';
import { navigate } from '../../router';
import { useSession } from '../../session';
import { Aide, Button, Field, Form, Modal, useDialogs, useToast, val } from '../../ui';
import { DatePicker } from '../../DatePicker';
import type { TabProps } from './ProjectPage';

export function SettingsTab({ board, reload, can }: TabProps) {
  const { toast, showError } = useToast();
  const { confirm } = useDialogs();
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

  const sorted = [...board.columns].sort((a, b) => a.position - b.position);
  const moveColumn = (i: number, dir: number) => act(async () => {
    const ids = sorted.map((c) => c.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    await api('PUT', `/api/projects/${id}/columns/order`, { ids });
  });
  const patchColumn = (cid: number, body: object) => act(() => api('PATCH', `/api/columns/${cid}`, body))();

  return (
    <div className="reglages">
      <div className="card r-projet">
        <h2>Projet</h2>
        <Form onSubmit={async (f) => {
          await api('PATCH', `/api/projects/${id}`, {
            name: val(f, 'name'), description: val(f, 'description'), start_date: val(f, 'start_date'), target_date: val(f, 'target_date'),
            wip_per_person: Number(val(f, 'wip_per_person')),
          });
          toast('Projet enregistré.');
          await reload();
        }}>
          <Field label="Nom" help="Le nom affiché dans la liste des projets et en haut du tableau."><input name="name" defaultValue={p.name} /></Field>
          <Field label="Description" help="Une phrase pour dire ce que le projet doit livrer. Elle s'affiche dans la liste des projets."><textarea name="description" rows={2} defaultValue={p.description} /></Field>
          <div className="r-dates">
            <Field label="Date de début" help="Le premier jour du projet : la courbe d'avancement part de cette date."><DatePicker name="start_date" defaultValue={p.start_date} required /></Field>
            <Field label="Date cible" help="L'engagement du projet, la date promise. Si un cap la dépasse, CapJ affiche une alerte."><DatePicker name="target_date" defaultValue={p.target_date} required min={p.start_date} /></Field>
            <Field label="Fin prévue" help="La date du dernier cap. Elle ne se modifie pas ici : elle suit la frise des caps, en haut du tableau."><DatePicker value={board.caps.at(-1)?.target_date ?? p.target_date} disabled /></Field>
          </div>
          <Field label="Limite « en cours » par personne" help="Nombre de tickets « en cours » qu'une personne peut avoir en même temps. Au-delà, une alerte s'affiche, sans jamais bloquer."><input name="wip_per_person" type="number" min={1} max={20} defaultValue={p.wip_per_person} /></Field>
          <Button type="submit" primary>Enregistrer</Button>
        </Form>
      </div>

      <div className="card r-colonnes">
        <h2>Colonnes <Aide label="Colonnes">Les étapes du tableau, de gauche à droite. Un ticket avance de colonne en colonne jusqu'à la dernière, celle des tickets faits.</Aide></h2>
        <div style={{ overflowX: 'auto' }}>
          <table className="list r-table-colonnes">
            <thead><tr>
              <th>Nom</th>
              <th>Limite <Aide label="Limite">Nombre maximum de tickets dans la colonne. Au-delà, la colonne passe en alerte, sans bloquer. Laissez vide pour ne pas limiter.</Aide></th>
              <th>Périmètre <Aide label="Périmètre">Cochée : les tickets de la colonne comptent dans l'avancement du cap (compteur « faits » et courbe). Décochez-la pour une colonne d'attente ou d'idées.</Aide></th>
              <th><span className="sr-only">Actions</span></th>
            </tr></thead>
            <tbody>{sorted.map((c, i) => (
              <tr key={c.id}>
                <td><input className="r-nom-colonne" defaultValue={c.name} aria-label="Nom de la colonne" onBlur={(e) => { if (e.target.value !== c.name) void patchColumn(c.id, { name: e.target.value }); }} /></td>
                <td><input type="number" min={1} style={{ width: 76 }} defaultValue={c.wip_limit ?? ''} placeholder="—" aria-label={`Limite de la colonne ${c.name}`}
                  onBlur={(e) => { const v = e.target.value ? Number(e.target.value) : null; if (v !== c.wip_limit) void patchColumn(c.id, { wip_limit: v }); }} /></td>
                <td className="r-centre"><input type="checkbox" checked={!!c.in_scope} aria-label={`${c.name} dans le périmètre`} onChange={(e) => { void patchColumn(c.id, { in_scope: e.target.checked }); }} /></td>
                <td><div className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
                  <button type="button" className="icon" aria-label={`Monter ${c.name}`} title="Monter (vers la gauche du tableau)" disabled={i === 0} onClick={moveColumn(i, -1)}>↑</button>
                  <button type="button" className="icon" aria-label={`Descendre ${c.name}`} title="Descendre (vers la droite du tableau)" disabled={i === sorted.length - 1} onClick={moveColumn(i, 1)}>↓</button>
                  <button type="button" className="icon supprimer" aria-label={`Supprimer la colonne ${c.name}`} title="Supprimer la colonne" onClick={async () => {
                    if (await confirm({ title: `Supprimer la colonne « ${c.name} » ?`, message: 'Ses tickets restent dans le projet : déplacez-les avant si besoin.', confirmLabel: 'Supprimer', danger: true })) void act(() => api('DELETE', `/api/columns/${c.id}`))();
                  }}><Corbeille /></button>
                </div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <Form className="row" style={{ marginTop: 10 }} onSubmit={async (f) => { await api('POST', `/api/projects/${id}/columns`, { name: val(f, 'name') }); f.reset(); await reload(); }}>
          <div style={{ flex: 1 }}><input name="name" placeholder="Nouvelle colonne" aria-label="Nom de la nouvelle colonne" /></div>
          <Button type="submit">Ajouter</Button>
        </Form>
      </div>

      <ListEditor title="Domaines" help="Les grandes parties du projet (par exemple Front, Back, Design). Chaque ticket peut en avoir un, pour filtrer le tableau."
        items={board.domains} base="/api/domains" createUrl={`/api/projects/${id}/domains`} reload={reload} />
      <ListEditor title="Types de tickets" help="La nature du travail (par exemple Fonctionnalité, Bug). Facultatif sur chaque ticket, utile pour filtrer."
        items={board.types} base="/api/types" createUrl={`/api/projects/${id}/types`} reload={reload} />

      <div className="card r-petit">
        <h2>Actions</h2>
        <div className="stack" style={{ gap: 12 }}>
          <div className="row">
            <Button onClick={async () => {
              try {
                const r = await api<{ id: number }>('POST', `/api/projects/${id}/duplicate`, {});
                toast('Projet dupliqué (structure seule, sans tickets).');
                navigate(`/projets/${r.id}/reglages`);
              } catch (e) { showError(e); }
            }}>Dupliquer la structure</Button>
            <Aide label="Dupliquer la structure">Crée un nouveau projet avec les mêmes colonnes, domaines, types et règles du jeu, sans les tickets.</Aide>
          </div>
          <div className="row">
            <Button onClick={async () => {
              if (await confirm({ title: 'Archiver ce projet ?', message: 'Il passera en lecture seule et ne comptera plus dans la limite de votre offre. Vous pourrez le désarchiver.', confirmLabel: 'Archiver' })) void act(() => api('PATCH', `/api/projects/${id}`, { archived: true }))();
            }}>Archiver</Button>
            <Aide label="Archiver">Le projet passe en lecture seule et ne compte plus dans la limite de votre offre. Réversible à tout moment.</Aide>
          </div>
          {can.admin && <div className="row">
            <Button danger onClick={() => setDeleting(true)}>Supprimer le projet</Button>
            <Aide label="Supprimer le projet">Le projet part 30 jours dans la corbeille de l'organisation, puis il est supprimé définitivement.</Aide>
          </div>}
        </div>
      </div>
      {deleteDialog}
    </div>
  );
}

// Icône corbeille (boutons de suppression, en rouge).
const Corbeille = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /></svg>
);

// Liste renommable (domaines, types) avec ajout et suppression.
function ListEditor({ title, help, items, base, createUrl, reload }: {
  title: string; help: string; items: { id: number; name: string }[]; base: string; createUrl: string; reload: () => Promise<void>;
}) {
  const { showError } = useToast();
  const { confirm } = useDialogs();
  return (
    <div className="card r-petit">
      <h2>{title} <Aide label={title}>{help}</Aide></h2>
      <ul style={{ padding: 0, listStyle: 'none' }}>{items.map((it) => (
        <li key={it.id} className="row" style={{ marginBottom: 6, flexWrap: 'nowrap' }}>
          <input defaultValue={it.name} style={{ flex: 1, width: 'auto', minWidth: 0 }} aria-label={`Renommer ${it.name}`}
            onBlur={async (e) => { if (e.target.value !== it.name) { await api('PATCH', `${base}/${it.id}`, { name: e.target.value }).catch(showError); await reload(); } }} />
          <button type="button" className="icon supprimer" aria-label={`Supprimer ${it.name}`} title="Supprimer" onClick={async () => {
            if (!(await confirm({ title: `Supprimer « ${it.name} » ?`, message: "Les tickets concernés n'auront plus de valeur pour ce champ.", confirmLabel: 'Supprimer', danger: true }))) return;
            await api('DELETE', `${base}/${it.id}`).catch(showError);
            await reload();
          }}><Corbeille /></button>
        </li>
      ))}</ul>
      <Form className="row" onSubmit={async (f) => { await api('POST', createUrl, { name: val(f, 'name') }); f.reset(); await reload(); }}>
        <div style={{ flex: 1 }}><input name="name" placeholder="Ajouter…" aria-label={`Ajouter à ${title}`} /></div>
        <Button type="submit">Ajouter</Button>
      </Form>
    </div>
  );
}
