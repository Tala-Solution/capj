// Liste des projets de l'organisation et création d'un projet.
import { useState } from 'react';
import { api } from '../api';
import { ApiErrorPage, Layout } from '../Layout';
import { Link, navigate } from '../router';
import { useOrgSession } from '../session';
import type { ProjectSummary, Template } from '../types';
import { Button, Field, Form, Loading, Modal, Pastille, Progress, useLoad, useToast, val } from '../ui';
import { fmtDate, todayIso } from '../util';

export function ProjectsPage() {
  const { org, me } = useOrgSession();
  const { toast } = useToast();
  const { data, error } = useLoad(() => api<{ projects: ProjectSummary[]; templates: Template[] }>('GET', '/api/projects'), []);
  const [creating, setCreating] = useState(false);
  if (error) return <ApiErrorPage error={error} />;
  if (!data) return <Layout active="projets"><Loading /></Layout>;

  const active = data.projects.filter((p) => !p.archived), archived = data.projects.filter((p) => p.archived);
  const ro = org.read_only;
  const openCreate = () => {
    if (!me.email_verified) return toast("Confirmez d'abord votre adresse e-mail (lien reçu par e-mail).", { kind: 'warn' });
    setCreating(true);
  };

  return (
    <Layout active="projets">
      <Pastille>{org.name}</Pastille>
      <div className="row" style={{ marginBottom: 14 }}>
        <h1 style={{ margin: 0 }}>Projets</h1>
        <span className="spacer" />
        {!ro && <Button primary onClick={openCreate}>+ Nouveau projet</Button>}
      </div>
      {active.length ? <div className="grid">{active.map((p) => <ProjectCard key={p.id} p={p} />)}</div> : (
        <div className="card center stack">
          <h2>Aucun projet pour l'instant</h2>
          <p className="muted">Créez votre premier projet : un nom et une date cible suffisent.</p>
          {!ro && <div><Button primary onClick={openCreate}>Créer mon premier projet</Button></div>}
        </div>
      )}
      {archived.length > 0 && (
        <details className="folded">
          <summary>Projets archivés ({archived.length})</summary>
          <div className="grid" style={{ marginTop: 10 }}>{archived.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
        </details>
      )}
      {creating && <NewProjectDialog templates={data.templates} onClose={() => setCreating(false)} />}
    </Layout>
  );
}

function ProjectCard({ p }: { p: ProjectSummary }) {
  return (
    <Link className="card" href={`/projets/${p.id}`} style={{ textDecoration: 'none', color: 'inherit', display: 'block' }}>
      <div className="row"><h2 style={{ margin: 0 }}>{p.name}</h2><span className="spacer" />{p.archived && <span className="pill">Archivé</span>}</div>
      {p.description && <p className="muted small">{p.description}</p>}
      <div className="row" style={{ margin: '10px 0' }}>
        <span className="countdown" style={{ fontSize: '1.5rem' }}>{p.days_left >= 0 ? `J-${p.days_left}` : `J+${-p.days_left}`}</span>
        <span className="muted small">{p.workdays_left} jours ouvrés · cible {fmtDate(p.target_date)}</span>
      </div>
      <Progress pct={p.pct} label="Avancement" />
      <div className="small muted" style={{ marginTop: 4 }}>{p.done} / {p.total} tickets faits ({p.pct} %)</div>
    </Link>
  );
}

function NewProjectDialog({ templates, onClose }: { templates: Template[]; onClose: () => void }) {
  return (
    <Modal title="Nouveau projet" onClose={onClose}>
      <Form onSubmit={async (f) => {
        const r = await api<{ id: number }>('POST', '/api/projects', {
          name: val(f, 'name'), start_date: val(f, 'start_date'), target_date: val(f, 'target_date'), template: val(f, 'template'), description: val(f, 'description'),
        });
        onClose();
        navigate(`/projets/${r.id}?ajout=1`);
      }}>
        <Field label="Nom du projet"><input name="name" placeholder="Ex. : Lancement du site" required autoFocus /></Field>
        <div className="two">
          <Field label="Date de début"><input name="start_date" type="date" defaultValue={todayIso()} /></Field>
          <Field label="Date cible"><input name="target_date" type="date" required /></Field>
        </div>
        <Field label="Modèle" hint="Le modèle prépare colonnes, domaines et types de tickets. Il ne crée aucun ticket.">
          <select name="template">{templates.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select>
        </Field>
        <Field label="Description (facultatif)"><textarea name="description" rows={2} /></Field>
        <Button type="submit" primary>Créer le projet</Button>
      </Form>
    </Modal>
  );
}
