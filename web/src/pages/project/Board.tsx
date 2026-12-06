// Tableau Kanban : filtres mémorisés, saisie rapide, glisser-déposer, clavier, limite « en cours », annulation.
// Les colonnes montrent les tickets du cap choisi dans la frise ; la réserve (tickets sans date) est à gauche.
// Dans le code, la réserve s'appelle « backlog » (cap_id = null) ; seul le libellé affiché est « Réserve ».
// Clic sur une carte : aperçu à droite (lecture seule). Double-clic : popup d'édition.
import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { api } from '../../api';
import type { Column, Filters, Ticket } from '../../types';
import { capLabel } from './Caps';
import { InlineAdd, NewTicketDialog } from './NewTicket';
import { Avatar, Button, useToast } from '../../ui';
import { domainClass, statusClass } from './colors';
import type { TabProps } from './ProjectPage';
import { fmtDate } from '../../util';

const EMPTY: Filters = { assignee: '', domain: '', type: '', text: '' };
const byPosition = (a: Ticket, b: Ticket) => a.position - b.position;

// Le ticket en aperçu et la popup d'édition sont gérés par la page projet.
export function BoardTab({ board, reload, can, params, openId, setOpenId, onEdit, viewCapId }: TabProps & {
  params: URLSearchParams; openId: number | null; setOpenId: (id: number | null) => void; onEdit: (id: number) => void;
  viewCapId: number | null;
}) {
  const { toast, showError } = useToast();
  const [filters, setFilters] = useState<Filters>(() => {
    const f: Filters = { ...EMPTY, ...(board.filters || {}) };
    if (params.get('mes') === '1') f.assignee = String(board.me); // parcours P2 : « Mes tickets »
    return f;
  });
  const focusAfterReload = useRef<number | null>(null);
  // Cap affiché : un cap clôturé se consulte (bilan) mais ne se modifie plus.
  const viewCap = board.caps.find((c) => c.id === viewCapId) ?? null;
  const capWrite = can.write && !!viewCap && !viewCap.closed_at;
  // Backlog replié ou non : simple confort, mémorisé dans ce navigateur.
  const backlogKey = `capj.backlog.${board.project.id}`;
  const [backlogOpen, setBacklogOpen] = useState(() => { try { return localStorage.getItem(backlogKey) !== '0'; } catch { return true; } });
  // Création de tickets : champ ouvert au bas d'une colonne (« backlog » ou id de colonne), ou fenêtre « Nouveau ticket ».
  const [composer, setComposer] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(() => params.get('ajout') === '1'); // parcours P1 : juste après la création du projet
  // Touche N : nouveau ticket, sauf pendant une saisie ou quand une fenêtre est ouverte.
  useEffect(() => {
    if (!can.write) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, select, [contenteditable="true"]') || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      setNewOpen(true);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [can.write]);
  const toggleBacklog = () => setBacklogOpen((o) => { try { localStorage.setItem(backlogKey, o ? '0' : '1'); } catch { /* stockage indisponible */ } return !o; });
  // Description du cap : une seule ligne par défaut (place rendue aux tickets), dépliable d'un clic.
  // Le choix est mémorisé dans ce navigateur, pour tous les projets.
  const descKey = 'capj.description-cap.ouverte';
  const [descOpen, setDescOpen] = useState(() => { try { return localStorage.getItem(descKey) === '1'; } catch { return false; } });
  const toggleDesc = () => setDescOpen((o) => { try { localStorage.setItem(descKey, o ? '0' : '1'); } catch { /* stockage indisponible */ } return !o; });
  // Version sur une ligne : les lignes (et leurs tirets de liste) deviennent « a · b · c ».
  const descOneLine = (viewCap?.description ?? '').split('\n').map((l) => l.replace(/^\s*[-–•*]\s*/, '').trim()).filter(Boolean).join(' · ');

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
  const ticketsOf = (colId: number) => board.tickets.filter((t) => t.cap_id !== null && t.cap_id === viewCapId && t.column_id === colId).sort(byPosition);
  const backlog = board.tickets.filter((t) => t.cap_id === null).sort(byPosition);
  const memberName = (uid: number | null) => board.members.find((m) => m.id === uid)?.name || 'Non assigné';

  const visible = (t: Ticket) => {
    if (filters.assignee === 'none' && t.assignee_id) return false;
    if (filters.assignee && filters.assignee !== 'none' && String(t.assignee_id) !== filters.assignee) return false;
    if (filters.domain && String(t.domain_id) !== filters.domain) return false;
    if (filters.type && String(t.type_id) !== filters.type) return false;
    if (filters.text && !`${t.title} ${t.description.replace(/<[^>]+>/g, ' ')}`.toLowerCase().includes(filters.text.toLowerCase())) return false;
    return true;
  };

  // Change le cap d'un ticket (null = backlog), avec annulation possible.
  async function setCap(t: Ticket, capId: number | null, extra: Record<string, unknown> = {}): Promise<void> {
    const prevCap = t.cap_id;
    try {
      const r = await api<{ warnings: string[] }>('PATCH', `/api/tickets/${t.id}`, { cap_id: capId, ...extra });
      r.warnings.forEach((w) => toast(w, { kind: 'warn', duration: 7000 }));
      focusAfterReload.current = t.id;
      await reload();
      const dest = capId === null ? 'réserve' : board.caps.find((c) => c.id === capId)?.name ?? 'cap';
      toast(`« ${t.title} » → ${dest}`, { action: { label: 'Annuler', run: () => { void api('PATCH', `/api/tickets/${t.id}`, { cap_id: prevCap }).then(() => reload()).catch(showError); } } });
    } catch (e) { showError(e); void reload(); }
  }

  async function moveTicket(t: Ticket, columnId: number, index: number, silent = false): Promise<void> {
    // Venue du backlog (ou d'un autre cap) : elle entre dans le cap affiché.
    if (t.cap_id !== viewCapId) { if (viewCapId !== null) await setCap(t, viewCapId, { column_id: columnId, index }); return; }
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
        onDragOver={capWrite ? (e) => { e.preventDefault(); e.currentTarget.classList.add('over'); } : undefined}
        onDragLeave={capWrite ? (e) => e.currentTarget.classList.remove('over') : undefined}
        onDrop={capWrite ? onDrop : undefined}>
        <div className="col-head row">
          <h2 className={`status ${statusClass(board, col)}${over ? ' alert' : ''}`} style={{ margin: 0 }}>
            {col.name} <span className="n" title={col.wip_limit ? `Limite : ${col.wip_limit}` : undefined}>{col.wip_limit ? `${tickets.length}/${col.wip_limit}` : tickets.length}</span>
          </h2>
          {!col.in_scope && <span className="pill" title="Hors périmètre : ne compte pas dans l'avancement">hors périmètre</span>}
        </div>
        <div className="col-body">
          {shown.map((t) => renderCard(t, col))}
          {!shown.length && composer !== `col-${col.id}` && <div className="vide">{tickets.length ? 'Aucun ticket ne correspond aux filtres' : 'Vide'}</div>}
        </div>
        {capWrite && viewCap && !col.is_done && (composer === `col-${col.id}` ? (
          <InlineAdd board={board} capId={viewCap.id} columnId={col.id} where={`${viewCap.name} · ${col.name}`} reload={reload} onClose={() => setComposer(null)} />
        ) : (
          <button type="button" className="ajouter-ici" onClick={() => setComposer(`col-${col.id}`)}>+ Ajouter un ticket</button>
        ))}
      </div>
    );
  };

  // Appelée comme une fonction (et non comme un composant) pour que les cartes ne soient pas recréées à chaque rendu.
  function renderCard(t: Ticket, col: Column) {
    const domain = board.domains.find((d) => d.id === t.domain_id);
    const type = board.types.find((x) => x.id === t.type_id);
    const nextCol = !col.folded ? main[main.findIndex((c) => c.id === col.id) + 1] : undefined;
    const clips = board.attachment_counts?.[t.id] ?? 0;
    const notes = board.comment_counts?.[t.id] ?? 0;
    const overWip = !!col.is_wip && !!t.assignee_id && (board.wip.per_person[t.assignee_id] || 0) > board.wip.limit;
    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter' && e.target === e.currentTarget) { e.preventDefault(); if (e.shiftKey && can.write) onEdit(t.id); else setOpenId(t.id); return; }
      if (!e.altKey || !capWrite) return;
      const ci = ordered.findIndex((c) => c.id === col.id);
      const colTickets = ticketsOf(col.id);
      const ti = colTickets.findIndex((x) => x.id === t.id);
      if (e.key === 'ArrowRight' && ordered[ci + 1]) { e.preventDefault(); void moveTicket(t, ordered[ci + 1].id, 9999); }
      if (e.key === 'ArrowLeft' && ordered[ci - 1]) { e.preventDefault(); void moveTicket(t, ordered[ci - 1].id, 9999); }
      if (e.key === 'ArrowUp' && ti > 0) { e.preventDefault(); void moveTicket(t, col.id, ti - 1, true); }
      if (e.key === 'ArrowDown' && ti < colTickets.length - 1) { e.preventDefault(); void moveTicket(t, col.id, ti + 1, true); }
    };
    return (
      <div key={t.id} className={`tcard${t.id === openId ? ' selected' : ''}${col.is_done ? ' done' : ''}`} tabIndex={0} aria-pressed={t.id === openId} data-ticket={t.id} role="button" draggable={capWrite}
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
          {notes > 0 && (
            <span className="clip" title={`${notes} commentaire${notes > 1 ? 's' : ''}`}>
              <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5.5A8 8 0 1 1 21 12z" /></svg>{notes}
            </span>
          )}
          {overWip && <span className="pill warn" title="Limite « en cours » dépassée pour ce responsable">limite</span>}
          {t.assignee_id && <Avatar name={memberName(t.assignee_id)} title={memberName(t.assignee_id)} colorKey={t.assignee_id} />}
          {nextCol && capWrite && (
            <button type="button" className="icon next small" title={`Étape suivante : ${nextCol.name}`} aria-label={`Passer à ${nextCol.name}`}
              onClick={() => { void moveTicket(t, nextCol.id, 9999); }}>→</button>
          )}
        </div>
      </div>
    );
  }

  // Carte du backlog : titre, type, et un bouton pour l'envoyer dans le cap affiché.
  function renderBacklogCard(t: Ticket) {
    const type = board.types.find((x) => x.id === t.type_id);
    return (
      <div key={t.id} className={`tcard compact${t.id === openId ? ' selected' : ''}`} tabIndex={0} aria-pressed={t.id === openId} data-ticket={t.id} role="button" draggable={can.write}
        aria-label={`${t.title}. Réserve.${can.write ? ' Entrée : aperçu, Maj + Entrée : modifier.' : ''}`}
        onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) setOpenId(t.id); }}
        onDoubleClick={(e) => { if (!(e.target as HTMLElement).closest('button')) { if (can.write) onEdit(t.id); else setOpenId(t.id); } }}
        onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) { e.preventDefault(); if (e.shiftKey && can.write) onEdit(t.id); else setOpenId(t.id); } }}
        onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(t.id)); e.currentTarget.classList.add('dragging'); }}
        onDragEnd={(e) => e.currentTarget.classList.remove('dragging')}>
        <div className="t">{t.title}</div>
        <div className="meta">
          {type && <span>{type.name}</span>}
          {t.size && <span title="Taille">{t.size}</span>}
          {capWrite && viewCap && (
            <button type="button" className="vers-cap" title={`Ajouter au ${capLabel(viewCap)}`} aria-label={`Ajouter « ${t.title} » au ${viewCap.name}`}
              onClick={() => { void setCap(t, viewCap.id); }}>→ {viewCap.name}</button>
          )}
        </div>
      </div>
    );
  }
  const backlogShown = backlog.filter(visible);
  const onBacklogDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.currentTarget.classList.remove('over');
    const t = board.tickets.find((x) => x.id === Number(e.dataTransfer.getData('text/plain')));
    if (t && t.cap_id !== null) void setCap(t, null);
  };
  const backlogEl = backlogOpen ? (
    <section className="backlog" aria-label="Réserve : tickets sans date"
      onDragOver={can.write ? (e) => { e.preventDefault(); e.currentTarget.classList.add('over'); } : undefined}
      onDragLeave={can.write ? (e) => e.currentTarget.classList.remove('over') : undefined}
      onDrop={can.write ? onBacklogDrop : undefined}>
      <div className="row backlog-head">
        <h2 style={{ margin: 0 }}>Réserve</h2>
        <span className="small muted">{backlog.length} · sans date</span>
        <span className="spacer" />
        <button type="button" className="icon ghost small" aria-label="Replier la réserve" title="Replier la réserve" onClick={toggleBacklog}>«</button>
      </div>
      <div className="col-body">
        {backlogShown.map(renderBacklogCard)}
        {!backlogShown.length && composer !== 'backlog' && <div className="vide">{backlog.length ? 'Aucun ticket ne correspond aux filtres' : 'Vide. Glissez ici un ticket à sortir du cap.'}</div>}
      </div>
      {can.write && (composer === 'backlog' ? (
        <InlineAdd board={board} capId={null} columnId={null} where="en réserve" reload={reload} onClose={() => setComposer(null)} />
      ) : (
        <button type="button" className="ajouter-ici" onClick={() => setComposer('backlog')}>+ Ajouter à la réserve</button>
      ))}
    </section>
  ) : (
    <button type="button" className="backlog-replie" onClick={toggleBacklog} aria-label={`Déplier la réserve (${backlog.length} tickets)`}
      onDragOver={can.write ? (e) => e.preventDefault() : undefined} onDrop={can.write ? onBacklogDrop : undefined}>
      <span>Réserve · {backlog.length}</span>
    </button>
  );

  const select = (key: keyof Filters, label: string, options: [string, string][]) => (
    <select aria-label={label} value={filters[key]} onChange={(e) => setFilter(key, e.target.value)}>
      <option value="">{label}</option>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );

  return (
    <div>
      <div className="filters">
        {can.write && (
          <Button primary noArrow onClick={() => setNewOpen(true)} title="Nouveau ticket (touche N)">
            + Nouveau ticket <kbd className="touche">N</kbd>
          </Button>
        )}
        {select('assignee', 'Tous les responsables', [[String(board.me), 'Mes tickets'], ['none', 'Non assignés'], ...board.members.filter((m) => m.id !== board.me).map((m): [string, string] => [String(m.id), m.name])])}
        {board.domains.length > 0 && select('domain', 'Tous les domaines', board.domains.map((d): [string, string] => [String(d.id), d.name]))}
        {select('type', 'Tous les types', board.types.map((t): [string, string] => [String(t.id), t.name]))}
        <input type="search" placeholder="Rechercher…" aria-label="Rechercher dans les tickets" value={filters.text} onChange={(e) => setFilter('text', e.target.value)} />
        {anyFilter && <Button ghost small onClick={() => setFilters(EMPTY)}>Effacer les filtres</Button>}
        <span className="spacer" />
        <details className="aide-tableau">
          <summary aria-label="Aide du tableau" title="Aide">?</summary>
          <ul className="small">
            <li><b>N</b> : nouveau ticket · <b>+ Ajouter</b> au bas d'une colonne : créer à cet endroit</li>
            <li>Coller plusieurs lignes : un ticket par ligne</li>
            <li>Clic sur une carte : aperçu · double-clic : modifier</li>
            <li>Glisser entre la réserve et le tableau : entrer dans le cap ou en sortir</li>
            <li>Clavier : Alt + ← → change de colonne, Alt + ↑ ↓ réordonne, Entrée ouvre l'aperçu, Maj + Entrée modifie</li>
          </ul>
        </details>
      </div>
      {newOpen && can.write && (
        <NewTicketDialog board={board} defaultCapId={capWrite ? viewCapId : board.active_cap_id} reload={reload} onClose={() => setNewOpen(false)} />
      )}
      {viewCap?.description && (
        <button type="button" className={`cap-description${descOpen ? ' ouverte' : ''}`} aria-expanded={descOpen} onClick={toggleDesc}
          title={descOpen ? 'Réduire la description du cap' : 'Afficher toute la description du cap'}>
          <b>{viewCap.name}</b>
          <span className="cap-description-texte">{descOpen ? viewCap.description : descOneLine}</span>
          <span className="cap-description-bascule" aria-hidden="true">{descOpen ? 'Réduire ▴' : 'Voir tout ▾'}</span>
        </button>
      )}
      {viewCap?.closed_at && <p className="notice small">{viewCap.name} est clôturé depuis le {fmtDate(viewCap.closed_at)} : vous consultez son bilan. Les tickets non faits ont été reportés.</p>}
      {!viewCap && <p className="notice small">Aucun cap : ajoutez un cap (un nom et une date) dans la frise pour planifier des tickets.</p>}
      <div className="board-zone">
        {backlogEl}
        <div className="board">{main.map(columnEl)}</div>
      </div>
      {folded.length > 0 && (
        <details className="folded" open={folded.some((c) => ticketsOf(c.id).length > 0) || undefined}>
          <summary>{folded.map((c) => `${c.name} (${ticketsOf(c.id).length})`).join(' · ')}</summary>
          <div className="folded-board">{folded.map(columnEl)}</div>
        </details>
      )}
    </div>
  );
}
