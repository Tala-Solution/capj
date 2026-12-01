// Tableau Kanban : filtres mémorisés, saisie rapide, glisser-déposer, clavier, limite « en cours », annulation.
// Clic sur une carte : aperçu à droite (lecture seule). Double-clic : popup d'édition.
import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { api } from '../../api';
import type { Column, Filters, Ticket } from '../../types';
import { Avatar, Button, Form, useToast, val } from '../../ui';
import { domainClass, statusClass } from './colors';
import type { TabProps } from './ProjectPage';

const EMPTY: Filters = { assignee: '', domain: '', type: '', text: '' };
const byPosition = (a: Ticket, b: Ticket) => a.position - b.position;

// Le ticket en aperçu et la popup d'édition sont gérés par la page projet.
export function BoardTab({ board, reload, can, params, openId, setOpenId, onEdit }: TabProps & {
  params: URLSearchParams; openId: number | null; setOpenId: (id: number | null) => void; onEdit: (id: number) => void;
}) {
  const { toast, showError } = useToast();
  const [filters, setFilters] = useState<Filters>(() => {
    const f: Filters = { ...EMPTY, ...(board.filters || {}) };
    if (params.get('mes') === '1') f.assignee = String(board.me); // parcours P2 : « Mes tickets »
    return f;
  });
  const focusAfterReload = useRef<number | null>(null);

  // Filtres mémorisés par utilisateur et par projet (enregistrés après une courte pause de saisie).
  useEffect(() => {
    const t = setTimeout(() => { api('PUT', `/api/projects/${board.project.id}/filters`, filters).catch(() => {}); }, 300);
    return () => clearTimeout(t);
  }, [filters, board.project.id]);

  // Après un déplacement, le focus clavier revient sur la carte déplacée.
  useEffect(() => {
    if (focusAfterReload.current) {
      document.querySelector<HTMLElement>(`[data-ticket="${focusAfterReload.current}"]`)?.focus();
      focusAfterReload.current = null;
    }
  }, [board]);

  const columns = [...board.columns].sort((a, b) => a.position - b.position);
  const main = columns.filter((c) => !c.folded), folded = columns.filter((c) => c.folded);
  const ordered = [...main, ...folded];
  const ticketsOf = (colId: number) => board.tickets.filter((t) => t.column_id === colId).sort(byPosition);
  const memberName = (uid: number | null) => board.members.find((m) => m.id === uid)?.name || 'Non assigné';

  const visible = (t: Ticket) => {
    if (filters.assignee === 'none' && t.assignee_id) return false;
    if (filters.assignee && filters.assignee !== 'none' && String(t.assignee_id) !== filters.assignee) return false;
    if (filters.domain && String(t.domain_id) !== filters.domain) return false;
    if (filters.type && String(t.type_id) !== filters.type) return false;
    if (filters.text && !`${t.title} ${t.description.replace(/<[^>]+>/g, ' ')}`.toLowerCase().includes(filters.text.toLowerCase())) return false;
    return true;
  };

  async function moveTicket(t: Ticket, columnId: number, index: number, silent = false): Promise<void> {
    const prevColumn = t.column_id;
    const prevIndex = ticketsOf(prevColumn).findIndex((x) => x.id === t.id);
    try {
      const r = await api<{ warnings: string[] }>('PATCH', `/api/tickets/${t.id}`, { column_id: columnId, index });
      r.warnings.forEach((w) => toast(w, { kind: 'warn', duration: 7000 }));
      focusAfterReload.current = t.id;
      await reload();
      if (!silent && prevColumn !== columnId) {
        const colName = board.columns.find((c) => c.id === columnId)?.name;
        toast(`« ${t.title} » → ${colName}`, { action: { label: 'Annuler', run: () => { void moveTicket({ ...t, column_id: columnId }, prevColumn, prevIndex, true); } } });
      }
    } catch (e) { showError(e); void reload(); }
  }

  const setFilter = (k: keyof Filters, v: string) => setFilters((f) => ({ ...f, [k]: v }));
  const anyFilter = filters.assignee || filters.domain || filters.type || filters.text;

  const columnEl = (col: Column) => {
    const tickets = ticketsOf(col.id);
    const shown = tickets.filter(visible);
    const over = !!col.wip_limit && tickets.length > col.wip_limit;
    const onDrop = (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.currentTarget.classList.remove('over');
      const tid = Number(e.dataTransfer.getData('text/plain'));
      const t = board.tickets.find((x) => x.id === tid);
      if (!t) return;
      // Index : avant la première carte dont le milieu est sous le curseur.
      const cards = [...e.currentTarget.querySelectorAll<HTMLElement>('.tcard')].filter((c) => Number(c.dataset.ticket) !== tid);
      const i = cards.findIndex((c) => e.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
      const others = tickets.filter((x) => x.id !== tid);
      const index = i === -1 ? others.length : others.findIndex((x) => x.id === Number(cards[i].dataset.ticket));
      void moveTicket(t, col.id, index);
    };
    return (
      <div key={col.id} className={`col${col.is_done ? ' done-col' : ''}`} data-col={col.id} role="region" aria-label={`Colonne ${col.name}`}
        onDragOver={can.write ? (e) => { e.preventDefault(); e.currentTarget.classList.add('over'); } : undefined}
        onDragLeave={can.write ? (e) => e.currentTarget.classList.remove('over') : undefined}
        onDrop={can.write ? onDrop : undefined}>
        <div className="col-head row">
          <h2 className={`status ${statusClass(board, col)}${over ? ' alert' : ''}`} style={{ margin: 0 }}>
            {col.name} <span className="n" title={col.wip_limit ? `Limite : ${col.wip_limit}` : undefined}>{col.wip_limit ? `${tickets.length}/${col.wip_limit}` : tickets.length}</span>
          </h2>
          {!col.in_scope && <span className="pill" title="Hors périmètre : ne compte pas dans l'avancement">hors périmètre</span>}
        </div>
        <div className="col-body">
          {shown.map((t) => renderCard(t, col))}
          {!shown.length && <div className="vide">{tickets.length ? 'Aucun ticket ne correspond aux filtres' : 'Vide'}</div>}
        </div>
      </div>
    );
  };

  // Appelée comme une fonction (et non comme un composant) pour que les cartes ne soient pas recréées à chaque rendu.
  function renderCard(t: Ticket, col: Column) {
    const domain = board.domains.find((d) => d.id === t.domain_id);
    const type = board.types.find((x) => x.id === t.type_id);
    const nextCol = !col.folded ? main[main.findIndex((c) => c.id === col.id) + 1] : undefined;
    const clips = board.attachment_counts?.[t.id] ?? 0;
    const overWip = !!col.is_wip && !!t.assignee_id && (board.wip.per_person[t.assignee_id] || 0) > board.wip.limit;
    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter' && e.target === e.currentTarget) { e.preventDefault(); if (e.shiftKey && can.write) onEdit(t.id); else setOpenId(t.id); return; }
      if (!e.altKey || !can.write) return;
      const ci = ordered.findIndex((c) => c.id === col.id);
      const colTickets = ticketsOf(col.id);
      const ti = colTickets.findIndex((x) => x.id === t.id);
      if (e.key === 'ArrowRight' && ordered[ci + 1]) { e.preventDefault(); void moveTicket(t, ordered[ci + 1].id, 9999); }
      if (e.key === 'ArrowLeft' && ordered[ci - 1]) { e.preventDefault(); void moveTicket(t, ordered[ci - 1].id, 9999); }
      if (e.key === 'ArrowUp' && ti > 0) { e.preventDefault(); void moveTicket(t, col.id, ti - 1, true); }
      if (e.key === 'ArrowDown' && ti < colTickets.length - 1) { e.preventDefault(); void moveTicket(t, col.id, ti + 1, true); }
    };
    return (
      <div key={t.id} className={`tcard${t.id === openId ? ' selected' : ''}${col.is_done ? ' done' : ''}`} tabIndex={0} aria-pressed={t.id === openId} data-ticket={t.id} role="button" draggable={can.write}
        aria-label={`${t.title}. ${memberName(t.assignee_id)}. Colonne ${col.name}.${can.write ? ' Entrée : aperçu, Maj + Entrée : modifier.' : ''}`}
        onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) setOpenId(t.id); }}
        onDoubleClick={(e) => { if (!(e.target as HTMLElement).closest('button')) { if (can.write) onEdit(t.id); else setOpenId(t.id); } }}
        onKeyDown={onKeyDown}
        onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(t.id)); e.currentTarget.classList.add('dragging'); }}
        onDragEnd={(e) => e.currentTarget.classList.remove('dragging')}>
        <div className="t">{t.title}</div>
        <div className="meta">
          {domain && <span className={domainClass(board, domain.id)}>{domain.name}</span>}
          {type && <span>{type.name}</span>}
          {t.size && <span title="Taille">{t.size}</span>}
          {clips > 0 && (
            <span className="clip" title={`${clips} pièce${clips > 1 ? 's' : ''} jointe${clips > 1 ? 's' : ''}`}>
              <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9" /></svg>{clips}
            </span>
          )}
          {overWip && <span className="pill warn" title="Limite « en cours » dépassée pour ce responsable">limite</span>}
          {t.assignee_id && <Avatar name={memberName(t.assignee_id)} title={memberName(t.assignee_id)} colorKey={t.assignee_id} />}
          {nextCol && can.write && (
            <button type="button" className="icon next small" title={`Étape suivante : ${nextCol.name}`} aria-label={`Passer à ${nextCol.name}`}
              onClick={() => { void moveTicket(t, nextCol.id, 9999); }}>→</button>
          )}
        </div>
      </div>
    );
  }

  const select = (key: keyof Filters, label: string, options: [string, string][]) => (
    <select aria-label={label} value={filters[key]} onChange={(e) => setFilter(key, e.target.value)}>
      <option value="">{label}</option>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );

  return (
    <div>
      <div className="filters">
        {select('assignee', 'Tous les responsables', [[String(board.me), 'Mes tickets'], ['none', 'Non assignés'], ...board.members.filter((m) => m.id !== board.me).map((m): [string, string] => [String(m.id), m.name])])}
        {board.domains.length > 0 && select('domain', 'Tous les domaines', board.domains.map((d): [string, string] => [String(d.id), d.name]))}
        {select('type', 'Tous les types', board.types.map((t): [string, string] => [String(t.id), t.name]))}
        <input type="search" placeholder="Rechercher…" aria-label="Rechercher dans les tickets" value={filters.text} onChange={(e) => setFilter('text', e.target.value)} />
        {anyFilter && <Button ghost small onClick={() => setFilters(EMPTY)}>Effacer les filtres</Button>}
        <span className="spacer" />
        <span className="small muted">Clavier : Alt + ← → change de colonne, Alt + ↑ ↓ réordonne, Entrée ouvre l'aperçu, Maj + Entrée modifie.</span>
      </div>
      {can.write && <QuickAdd projectId={board.project.id} autoFocus={params.get('ajout') === '1'} reload={reload} />}
      <p className="astuce">Clic sur une carte : aperçu à droite · Double-clic : modifier le ticket</p>
      <div className="board">{main.map(columnEl)}</div>
      {folded.length > 0 && (
        <details className="folded" open={folded.some((c) => ticketsOf(c.id).length > 0) || undefined}>
          <summary>{folded.map((c) => `${c.name} (${ticketsOf(c.id).length})`).join(' · ')}</summary>
          <div className="folded-board">{folded.map(columnEl)}</div>
        </details>
      )}
    </div>
  );
}

// Saisie rapide : un titre par ligne (on peut coller une liste), Entrée pour valider.
function QuickAdd({ projectId, autoFocus, reload }: { projectId: number; autoFocus: boolean; reload: () => Promise<void> }) {
  const { toast } = useToast();
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (autoFocus) ref.current?.focus(); }, [autoFocus]);
  const grow = () => { const ta = ref.current; if (ta) { ta.style.height = 'auto'; ta.style.height = `${Math.min(220, ta.scrollHeight + 2)}px`; } };
  return (
    <Form className="quickadd row" style={{ marginBottom: 12, alignItems: 'flex-start' }} onSubmit={async (f) => {
      const titles = val(f, 'titles').split('\n').map((s) => s.trim()).filter(Boolean);
      if (!titles.length) return;
      const r = await api<{ ids: number[] }>('POST', `/api/projects/${projectId}/tickets`, { titles });
      toast(`${r.ids.length} ticket${r.ids.length > 1 ? 's' : ''} ajouté${r.ids.length > 1 ? 's' : ''}.`);
      f.reset(); grow();
      await reload();
      ref.current?.focus();
    }}>
      <div style={{ flex: 1, minWidth: 240 }}>
        <textarea ref={ref} name="titles" rows={1} aria-label="Ajouter des tickets"
          placeholder="Ajouter des tickets : un titre par ligne (collez une liste), puis Entrée"
          onInput={grow}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
      </div>
      <Button type="submit" primary>Ajouter</Button>
    </Form>
  );
}
