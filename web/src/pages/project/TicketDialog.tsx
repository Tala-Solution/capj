// Fiche d'un ticket, en panneau latéral à côté du tableau (design « A3 · Lavande ») :
// titre, propriétés, taille, notes, historique, suppression avec annulation. Échap ferme la fiche.
import { useEffect, useRef } from 'react';
import { api } from '../../api';
import type { Board, HistoryEntry, Ticket } from '../../types';
import { Button, Form, useLoad, useToast, val } from '../../ui';
import { fmtDateTime } from '../../util';

interface Props {
  ticket: Ticket; board: Board; can: { write: boolean; admin: boolean };
  reload: () => Promise<void>; onClose: () => void;
}

const SIZES = ['', 'S', 'M', 'L'] as const;

export function TicketPanel({ ticket: t, board, can, reload, onClose }: Props) {
  const { toast, showError } = useToast();
  const ro = !can.write;
  const canDelete = can.admin || t.author_id === board.me;
  const { data: hist } = useLoad(() => api<{ author: string; entries: HistoryEntry[] }>('GET', `/api/tickets/${t.id}/history`), [t.id]);
  const num = (v: string) => (v === '' ? null : Number(v));
  const ref = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // À l'ouverture, la fiche prend le focus (lecteurs d'écran, clavier) ; Échap la ferme et rend le focus à la carte.
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    if (window.matchMedia('(max-width: 900px)').matches) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      closeRef.current();
      document.querySelector<HTMLElement>(`[data-ticket="${t.id}"]`)?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [t.id]); // seulement quand on ouvre un autre ticket (pas à chaque rechargement temps réel)

  const remove = async () => {
    if (!confirm(`Supprimer le ticket « ${t.title} » ?`)) return;
    try {
      await api('DELETE', `/api/tickets/${t.id}`);
      onClose();
      await reload();
      toast('Ticket supprimé.', { action: { label: 'Annuler', run: async () => { await api('POST', `/api/tickets/${t.id}/restore`); await reload(); } } });
    } catch (e) { showError(e); }
  };

  const describe = (e: HistoryEntry) => {
    if (e.field === 'création') return 'a créé le ticket';
    if (e.field === 'suppression') return 'a supprimé le ticket';
    if (e.field === 'restauration') return 'a restauré le ticket';
    return `${e.field} : ${e.old_value ?? '—'} → ${e.new_value ?? '—'}`;
  };

  // Une ligne de propriété : libellé à gauche, liste déroulante sobre à droite.
  const prop = (name: string, label: string, value: number | null, options: [number | string, string][], empty: string) => (
    <>
      <label htmlFor={`fiche-${name}`}>{label}</label>
      <select id={`fiche-${name}`} name={name} defaultValue={value ?? ''} disabled={ro}>
        {empty && <option value="">{empty}</option>}
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </>
  );

  return (
    <aside className="ticket-panel" ref={ref} tabIndex={-1} aria-labelledby="fiche-titre">
      <div className="liseret" aria-hidden="true" />
      <div className="row">
        <span id="fiche-titre" className="small muted" style={{ fontWeight: 600 }}>Ticket #{t.id}</span>
        <span className="spacer" />
        <button type="button" className="icon" aria-label="Fermer la fiche" title="Fermer (Échap)" onClick={onClose}>✕</button>
      </div>
      <Form style={{ display: 'flex', flexDirection: 'column', gap: 22 }} onSubmit={async (f) => {
        const r = await api<{ warnings: string[] }>('PATCH', `/api/tickets/${t.id}`, {
          title: val(f, 'title'), column_id: Number(val(f, 'column_id')), assignee_id: num(val(f, 'assignee_id')),
          domain_id: num(val(f, 'domain_id')), type_id: num(val(f, 'type_id')), size: val(f, 'size') || null, notes: val(f, 'notes'),
        });
        r.warnings.forEach((w) => toast(w, { kind: 'warn', duration: 7000 }));
        toast('Ticket enregistré.');
        await reload();
      }}>
        <textarea name="title" className="titre-fiche" aria-label="Titre" defaultValue={t.title} maxLength={160} rows={1} disabled={ro} required
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
        <div className="proprietes">
          {prop('column_id', 'Colonne', t.column_id, board.columns.map((c): [number, string] => [c.id, c.name]), '')}
          {prop('assignee_id', 'Responsable', t.assignee_id, board.members.map((m): [number, string] => [m.id, m.name]), 'Non assigné')}
          {prop('domain_id', 'Domaine', t.domain_id, board.domains.map((d): [number, string] => [d.id, d.name]), '—')}
          {prop('type_id', 'Type', t.type_id, board.types.map((x): [number, string] => [x.id, x.name]), '—')}
          <span className="small muted" id="fiche-taille" style={{ fontWeight: 500, fontSize: '.875rem' }}>Taille</span>
          <div className="tailles" role="radiogroup" aria-labelledby="fiche-taille">
            {SIZES.map((s) => (
              <label key={s || 'aucune'}>
                <input type="radio" name="size" value={s} defaultChecked={(t.size ?? '') === s} disabled={ro} />
                <span>{s || '—'}</span>
              </label>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor="fiche-notes">Notes</label>
          <textarea id="fiche-notes" name="notes" className="notes" rows={5} defaultValue={t.notes} disabled={ro} placeholder="Contexte, liens, critères de fin…" />
        </div>
        <p className="small muted" style={{ margin: 0 }}>Créé le {fmtDateTime(t.created_at)}{t.done_at ? ` · Fait le ${fmtDateTime(t.done_at)}` : ''}</p>
        {!ro && (
          <div className="actions">
            <Button type="submit" primary>Enregistrer</Button>
            {canDelete && <button type="button" className="lien-danger" onClick={remove}>Supprimer</button>}
          </div>
        )}
      </Form>
      <div>
        <h3 style={{ margin: '0 0 8px' }}>Historique</h3>
        <ul className="history small">
          {!hist ? <li className="muted">Chargement…</li> : (
            <>
              {hist.entries.map((e) => <li key={e.id}><b>{e.user_name || 'Utilisateur supprimé'}</b> · {fmtDateTime(e.at)} · {describe(e)}</li>)}
              <li className="muted">Auteur : {hist.author}</li>
            </>
          )}
        </ul>
      </div>
    </aside>
  );
}
