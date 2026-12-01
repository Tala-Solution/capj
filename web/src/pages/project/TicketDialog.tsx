// Fiche d'un ticket : champs modifiables, historique, suppression avec annulation.
import { api } from '../../api';
import type { Board, HistoryEntry, Ticket } from '../../types';
import { Button, Field, Form, Modal, useLoad, useToast, val } from '../../ui';
import { fmtDateTime } from '../../util';

interface Props {
  ticket: Ticket; board: Board; can: { write: boolean; admin: boolean };
  reload: () => Promise<void>; onClose: () => void;
}

export function TicketDialog({ ticket: t, board, can, reload, onClose }: Props) {
  const { toast, showError } = useToast();
  const ro = !can.write;
  const canDelete = can.admin || t.author_id === board.me;
  const { data: hist } = useLoad(() => api<{ author: string; entries: HistoryEntry[] }>('GET', `/api/tickets/${t.id}/history`), [t.id]);
  const num = (v: string) => (v === '' ? null : Number(v));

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

  return (
    <Modal title="Ticket" onClose={onClose}>
      <Form onSubmit={async (f) => {
        const r = await api<{ warnings: string[] }>('PATCH', `/api/tickets/${t.id}`, {
          title: val(f, 'title'), column_id: Number(val(f, 'column_id')), assignee_id: num(val(f, 'assignee_id')),
          domain_id: num(val(f, 'domain_id')), type_id: num(val(f, 'type_id')), size: val(f, 'size') || null, notes: val(f, 'notes'),
        });
        r.warnings.forEach((w) => toast(w, { kind: 'warn', duration: 7000 }));
        onClose();
        await reload();
      }}>
        <Field label="Titre"><input name="title" defaultValue={t.title} maxLength={160} disabled={ro} /></Field>
        <div className="two">
          <Field label="Colonne">
            <select name="column_id" defaultValue={t.column_id} disabled={ro}>{board.columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </Field>
          <Field label="Responsable">
            <select name="assignee_id" defaultValue={t.assignee_id ?? ''} disabled={ro}>
              <option value="">Non assigné</option>{board.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </Field>
          <Field label="Domaine">
            <select name="domain_id" defaultValue={t.domain_id ?? ''} disabled={ro}>
              <option value="">—</option>{board.domains.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <Field label="Type">
            <select name="type_id" defaultValue={t.type_id ?? ''} disabled={ro}>
              <option value="">—</option>{board.types.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
          <Field label="Taille">
            <select name="size" defaultValue={t.size ?? ''} disabled={ro}>
              <option value="">—</option>{['S', 'M', 'L'].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Notes"><textarea name="notes" rows={5} defaultValue={t.notes} disabled={ro} /></Field>
        <p className="small muted">Créé le {fmtDateTime(t.created_at)}{t.done_at ? ` · Fait le ${fmtDateTime(t.done_at)}` : ''}</p>
        <div className="row">
          {!ro && <Button type="submit" primary>Enregistrer</Button>}
          <span className="spacer" />
          {!ro && canDelete && <Button danger onClick={remove}>Supprimer</Button>}
        </div>
      </Form>
      <h3 style={{ marginTop: 18 }}>Historique</h3>
      <ul className="history small">
        {!hist ? <li className="muted">Chargement…</li> : (
          <>
            {hist.entries.map((e) => <li key={e.id}><b>{e.user_name || 'Utilisateur supprimé'}</b> · {fmtDateTime(e.at)} · {describe(e)}</li>)}
            <li className="muted">Auteur : {hist.author}</li>
          </>
        )}
      </ul>
    </Modal>
  );
}
