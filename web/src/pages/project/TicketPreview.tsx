// Aperçu d'un ticket en lecture seule, à droite du tableau (clic sur une carte). « Modifier » ouvre la popup d'édition.
import { useEffect, useRef } from 'react';
import { api } from '../../api';
import type { Board, HistoryEntry, Ticket } from '../../types';
import { Avatar, useLoad } from '../../ui';
import { fmtDateTime } from '../../util';
import { Attachments } from './Attachments';
import { domainClass, statusClass } from './colors';
import { Icon, RichView } from './RichText';

export function describeHistory(e: HistoryEntry): string {
  if (e.field === 'création') return 'a créé le ticket';
  if (e.field === 'suppression') return 'a supprimé le ticket';
  if (e.field === 'restauration') return 'a restauré le ticket';
  if (e.field === 'description' || e.field === 'notes') return 'a modifié la description';
  if (e.field === 'pièce jointe') return e.new_value ? `a joint « ${e.new_value} »` : `a retiré « ${e.old_value} »`;
  return `${e.field} : ${e.old_value ?? '—'} → ${e.new_value ?? '—'}`;
}

interface Props {
  ticket: Ticket; board: Board; can: { write: boolean; admin: boolean }; version: number;
  onEdit: () => void; onClose: () => void;
}

export function TicketPreview({ ticket: t, board, can, version, onEdit, onClose }: Props) {
  const ref = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const { data: hist } = useLoad(() => api<{ author: string; entries: HistoryEntry[] }>('GET', `/api/tickets/${t.id}/history`), [t.id, version]);
  const col = board.columns.find((c) => c.id === t.column_id);
  const assignee = board.members.find((m) => m.id === t.assignee_id);
  const domain = board.domains.find((d) => d.id === t.domain_id);
  const type = board.types.find((x) => x.id === t.type_id);

  // Sur petit écran, l'aperçu est sous le tableau : on le fait défiler à l'écran. Échap le ferme (si aucune popup n'est ouverte).
  useEffect(() => {
    if (window.matchMedia('(max-width: 1080px)').matches) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
      closeRef.current();
      document.querySelector<HTMLElement>(`[data-ticket="${t.id}"]`)?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [t.id]);

  return (
    <aside className="ticket-panel" ref={ref} aria-label={`Aperçu du ticket ${t.title}`}>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <span className="surtitre">Ticket #{t.id}</span>
        <span className="spacer" />
        {can.write && (
          <button type="button" className="btn-soft" onClick={onEdit}>
            <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>
            Modifier
          </button>
        )}
        <button type="button" className="icon ghost" aria-label="Fermer l'aperçu" title="Fermer (Échap)" onClick={onClose}>✕</button>
      </div>
      <h2>{t.title}</h2>
      <dl className="proprietes">
        <dt>Colonne</dt><dd><span className={`status ${statusClass(board, col)}`}>{col?.name ?? '—'}</span></dd>
        <dt>Responsable</dt><dd>{assignee ? <><Avatar name={assignee.name} colorKey={assignee.id} />{assignee.name}</> : <span className="muted">Non assigné</span>}</dd>
        <dt>Domaine</dt><dd>{domain ? <span className={domainClass(board, domain.id)}>{domain.name}</span> : <span className="muted">—</span>}</dd>
        <dt>Type</dt><dd>{type?.name ?? <span className="muted">—</span>}</dd>
        <dt>Taille</dt><dd>{t.size ?? <span className="muted">—</span>}</dd>
      </dl>
      <section aria-label="Description">
        <h3>Description</h3>
        <RichView html={t.description} />
      </section>
      <section aria-label="Pièces jointes">
        <h3 className="row" style={{ gap: 6 }}><Icon name="clip" size={14} />Pièces jointes</h3>
        <Attachments ticketId={t.id} editable={false} canRemove={() => false} version={version} />
      </section>
      <section aria-label="Historique">
        <h3>Historique</h3>
        <ul className="history small" style={{ paddingLeft: 18, margin: 0 }}>
          {!hist ? <li className="muted">Chargement…</li> : (
            <>
              {hist.entries.slice(0, 12).map((e) => <li key={e.id}><b>{e.user_name || 'Utilisateur supprimé'}</b> · {fmtDateTime(e.at)} · {describeHistory(e)}</li>)}
              <li className="muted">Auteur : {hist.author}{t.done_at ? ` · Fait le ${fmtDateTime(t.done_at)}` : ''}</li>
            </>
          )}
        </ul>
      </section>
      {can.write && <p className="astuce" style={{ margin: 0 }}>Astuce : double-cliquez sur une carte pour la modifier directement.</p>}
    </aside>
  );
}
