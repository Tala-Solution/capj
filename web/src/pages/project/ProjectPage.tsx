// Page projet : en-tête (compte à rebours, avancement, présence), onglets et temps réel.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api';
import { ApiErrorPage, Layout } from '../../Layout';
import { Link, navigate } from '../../router';
import type { Board } from '../../types';
import { Avatar, Loading, Progress, useToast } from '../../ui';
import { fmtDate } from '../../util';
import { BoardTab } from './Board';
import { TicketEditor } from './TicketEditor';
import { TicketPreview } from './TicketPreview';
import { DecisionsTab, PilotageTab, RulesTab } from './Panels';
import { SettingsTab } from './Settings';

export type ProjectTab = 'tableau' | 'pilotage' | 'decisions' | 'regles' | 'reglages';
const TABS: [ProjectTab, string][] = [['tableau', 'Tableau'], ['pilotage', 'Pilotage'], ['decisions', 'Décisions'], ['regles', 'Règles du jeu'], ['reglages', 'Réglages']];

// Ce que chaque onglet reçoit.
export interface TabProps {
  board: Board;
  reload: (flashId?: number) => Promise<void>;
  can: { write: boolean; admin: boolean };
  version: number; // augmente à chaque rechargement (temps réel compris)
}

export function ProjectPage({ id, tab, params }: { id: number; tab: ProjectTab; params: URLSearchParams }) {
  const { toast } = useToast();
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [present, setPresent] = useState<number[]>([]);
  const [version, setVersion] = useState(0);
  const [flash, setFlash] = useState<number | null>(null);
  // Aperçu (clic) ; un lien d'e-mail « ?ticket=ID » ouvre directement l'aperçu de ce ticket.
  const [openId, setOpenId] = useState<number | null>(() => Number(params.get('ticket')) || null);
  const [editId, setEditId] = useState<number | null>(null); // popup d'édition (double-clic)
  const meRef = useRef<number | null>(null);

  const reload = useCallback(async (flashId?: number) => {
    const b = await api<Board>('GET', `/api/projects/${id}`);
    meRef.current = b.me;
    setBoard(b);
    setVersion((v) => v + 1);
    if (flashId) setFlash(flashId);
  }, [id]);

  useEffect(() => { reload().catch(setError); }, [reload]);

  // Temps réel : les changements des autres membres rechargent le projet ; présence des membres connectés.
  useEffect(() => {
    const es = new EventSource(`/api/projects/${id}/events`);
    let timer: ReturnType<typeof setTimeout> | undefined;
    es.onmessage = (ev) => {
      const msg = JSON.parse(ev.data) as { type: string; by?: number; users?: number[]; ticket?: number };
      if (msg.type === 'presence') setPresent(msg.users || []);
      if (msg.type === 'deleted') { toast("Ce projet vient d'être supprimé."); navigate('/'); }
      if (msg.type === 'changed' && msg.by !== meRef.current) {
        clearTimeout(timer);
        timer = setTimeout(() => { reload(msg.ticket).catch(() => {}); }, 150);
      }
    };
    return () => { clearTimeout(timer); es.close(); };
  }, [id, reload, toast]);

  // Surbrillance brève du ticket modifié par un autre membre.
  useEffect(() => {
    if (!flash) return;
    document.querySelector(`[data-ticket="${flash}"]`)?.classList.add('flash');
    const t = setTimeout(() => setFlash(null), 1200);
    return () => clearTimeout(t);
  }, [flash, version]);

  if (error) return <ApiErrorPage error={error} />;
  if (!board) return <Layout active="projets"><Loading /></Layout>;

  const s = board.summary;
  const can = { write: !board.read_only, admin: board.role === 'admin' };
  const props: TabProps = { board, reload, can, version };
  const openTicket = tab === 'tableau' && openId ? board.tickets.find((t) => t.id === openId) : undefined;
  const editTicket = editId ? board.tickets.find((t) => t.id === editId) : undefined;
  const edit = (id: number) => { setOpenId(id); setEditId(id); };

  return (
    <Layout active="projets">
      {/* En-tête du projet, onglets, puis tableau et aperçu du ticket côte à côte. */}
      <div className="project-head-wrap">
        <div className="phead">
          <div>
            <h1 style={{ margin: 0 }}>{board.project.name}</h1>
            <div className="small muted">Du {fmtDate(board.project.start_date)} au {fmtDate(board.project.target_date)}{board.project.archived ? ' · Archivé (lecture seule)' : ''}</div>
          </div>
          <span className="spacer" />
          <div className="kpi"><span className="countdown">{s.days_left >= 0 ? `J-${s.days_left}` : `J+${-s.days_left}`}</span><span className="small muted">avant la date cible</span></div>
          <div className="kpi"><b>{s.workdays_left}</b><span className="small muted">jours ouvrés restants</span></div>
          <div className="kpi" style={{ minWidth: 170 }}><b>{s.done} / {s.total} faits</b><Progress pct={s.pct} label="Avancement du périmètre" /></div>
          <div className="row" aria-label="Membres connectés">
            {board.members.filter((m) => present.includes(m.id)).map((m) => <Avatar key={m.id} name={m.name} colorKey={m.id} online title={`${m.name} regarde le projet`} />)}
          </div>
        </div>
        {board.burndown.alert && (
          <div className="banner-warn" style={{ marginTop: 12 }}>
            ⚠️ La courbe dépasse le rythme idéal depuis 2 jours ouvrés. Pour tenir la date, sortez un ticket du périmètre (glissez-le dans « Plus tard »).
          </div>
        )}
      </div>
      <div className="project-layout">
      <section className="sheet">
      <nav className="tabs" aria-label="Sections du projet">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`/projets/${id}/${k}`} className={k === tab ? 'active' : ''} aria-current={k === tab ? 'page' : undefined}>{label}</Link>
        ))}
      </nav>
      {tab === 'tableau' && <BoardTab {...props} params={params} openId={openTicket ? openTicket.id : null} setOpenId={setOpenId} onEdit={edit} />}
      {tab === 'pilotage' && <PilotageTab {...props} />}
      {tab === 'decisions' && <DecisionsTab {...props} />}
      {tab === 'regles' && <RulesTab {...props} />}
      {tab === 'reglages' && <SettingsTab {...props} />}
      </section>
      {openTicket && <TicketPreview key={openTicket.id} ticket={openTicket} board={board} can={can} version={version} onEdit={() => setEditId(openTicket.id)} onClose={() => setOpenId(null)} />}
      {editTicket && can.write && <TicketEditor key={editTicket.id} ticket={editTicket} board={board} can={can} reload={reload} onClose={() => setEditId(null)} onDeleted={() => setOpenId(null)} />}
      </div>
    </Layout>
  );
}
