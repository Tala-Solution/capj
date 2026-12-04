// Popup d'édition d'un ticket (double-clic sur une carte, ou « Modifier » dans l'aperçu) : maquette B2, deux colonnes.
// À gauche : titre, description en texte riche (images collées), pièces jointes. À droite : propriétés.
import { useRef } from 'react';
import { api, uploadFile } from '../../api';
import type { Attachment, Board, Ticket } from '../../types';
import { useDialogs, Button, Form, Modal, useToast, val } from '../../ui';
import { fmtDateTime } from '../../util';
import { Attachments, type AttachmentsHandle } from './Attachments';
import { RichEditor, type RichEditorHandle } from './RichText';
import { canDeleteTicket, deleteTicket } from './TicketPreview';
import { capLabel, openCaps } from './Caps';

interface Props {
  ticket: Ticket; board: Board; can: { write: boolean; admin: boolean };
  reload: () => Promise<void>; onClose: () => void; onDeleted: () => void;
}

const SIZES = ['', 'S', 'M', 'L'] as const;

export function TicketEditor({ ticket: t, board, can, reload, onClose, onDeleted }: Props) {
  const { toast, showError } = useToast();
  const { confirm } = useDialogs();
  const editor = useRef<RichEditorHandle>(null);
  const files = useRef<AttachmentsHandle>(null);
  const form = useRef<HTMLDivElement>(null);
  const saved = useRef(false);
  const canDelete = canDeleteTicket(t, board, can);
  const author = board.members.find((m) => m.id === t.author_id)?.name ?? 'un ancien membre';
  const num = (v: string) => (v === '' ? null : Number(v));
  const closedCap = board.caps.find((c) => c.id === t.cap_id && c.closed_at) ?? null;

  // Fermeture sans enregistrer : on prévient si la description ou le titre ont changé.
  const beforeClose = async () => {
    if (saved.current) return true;
    const titleInput = form.current?.querySelector<HTMLInputElement>('input[name=title]');
    const dirty = editor.current?.isDirty() || (titleInput && titleInput.value !== t.title);
    return !dirty || confirm({ title: 'Fermer sans enregistrer ?', message: 'Vos modifications du titre ou de la description seront perdues.', confirmLabel: 'Fermer sans enregistrer', cancelLabel: 'Continuer à modifier', danger: true });
  };

  const uploadImage = async (file: File) => {
    const r = await uploadFile<{ attachment: Attachment }>(`/api/tickets/${t.id}/attachments?inline=1`, file);
    return r.attachment.url;
  };

  const remove = async () => {
    if (!(await confirm({ title: `Supprimer le ticket « ${t.title} » ?`, message: 'Il part dans la corbeille du projet.', confirmLabel: 'Supprimer', danger: true }))) return;
    try {
      saved.current = true;
      await deleteTicket(t, reload, toast);
      onDeleted();
    } catch (e) { showError(e); }
  };

  const submit = () => form.current?.querySelector('form')?.requestSubmit();
  const prop = (name: string, label: string, value: number | null, options: [number, string][], empty: string) => (
    <div>
      <label htmlFor={`edit-${name}`}>{label}</label>
      <select id={`edit-${name}`} name={name} defaultValue={value ?? ''}>
        {empty && <option value="">{empty}</option>}
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );

  return (
    <Modal title={`Modifier le ticket #${t.id}`} onClose={onClose} className="edition" beforeClose={beforeClose}
      heading={<span className="surtitre">Modifier · Ticket #{t.id}</span>}>
      <div ref={form}>
        <Form onSubmit={async (f) => {
          // Le cap n'est envoyé que s'il change (un ticket d'un cap clôturé garde son cap).
          const capValue = num(val(f, 'cap_id'));
          const r = await api<{ warnings: string[] }>('PATCH', `/api/tickets/${t.id}`, {
            ...(capValue !== t.cap_id ? { cap_id: capValue } : {}),
            title: val(f, 'title'), column_id: Number(val(f, 'column_id')), assignee_id: num(val(f, 'assignee_id')),
            domain_id: num(val(f, 'domain_id')), type_id: num(val(f, 'type_id')), size: val(f, 'size') || null,
            description: editor.current?.getHTML() ?? t.description,
          });
          r.warnings.forEach((w) => toast(w, { kind: 'warn', duration: 7000 }));
          saved.current = true;
          toast('Ticket enregistré.');
          await reload();
          f.closest('dialog')?.close();
        }}>
          <div style={{ padding: '12px 28px 0' }}>
            <input name="title" className="titre-edition" aria-label="Titre" defaultValue={t.title} maxLength={160} required
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }} />
          </div>
          <div className="corps">
            <div className="gauche">
              <section aria-label="Description">
                <h3>Description</h3>
                <RichEditor ref={editor} initial={t.description} label="Description" uploadImage={uploadImage}
                  onAttachFiles={(f) => files.current?.addFiles(f)} onPickAttachment={() => files.current?.pick()} onSubmitShortcut={submit} />
              </section>
              <section aria-label="Pièces jointes">
                <h3>Pièces jointes</h3>
                <Attachments ref={files} ticketId={t.id} editable canRemove={(a) => can.admin || a.author_id === board.me} />
              </section>
            </div>
            <div className="droite">
              {closedCap ? (
                <div><label htmlFor="edit-cap_id">Cap</label><select id="edit-cap_id" name="cap_id" defaultValue={closedCap.id} disabled><option value={closedCap.id}>{capLabel(closedCap)} (clôturé)</option></select></div>
              ) : prop('cap_id', 'Cap', t.cap_id, openCaps(board).map((c): [number, string] => [c.id, capLabel(c)]), 'Réserve (sans date)')}
              {prop('column_id', 'Colonne', t.column_id, board.columns.map((c): [number, string] => [c.id, c.name]), '')}
              {prop('assignee_id', 'Responsable', t.assignee_id, board.members.map((m): [number, string] => [m.id, m.name]), 'Non assigné')}
              {prop('domain_id', 'Domaine', t.domain_id, board.domains.map((d): [number, string] => [d.id, d.name]), '—')}
              {prop('type_id', 'Type', t.type_id, board.types.map((x): [number, string] => [x.id, x.name]), '—')}
              <div>
                <span id="edit-taille" style={{ display: 'block', fontSize: '.8125rem', color: 'var(--muted)', marginBottom: 4 }}>Taille</span>
                <div className="tailles" role="radiogroup" aria-labelledby="edit-taille">
                  {SIZES.map((s) => (
                    <label key={s || 'aucune'}>
                      <input type="radio" name="size" value={s} defaultChecked={(t.size ?? '') === s} />
                      <span>{s || '—'}</span>
                    </label>
                  ))}
                </div>
              </div>
              <p className="small muted" style={{ margin: '8px 0 0', lineHeight: 1.5 }}>
                Créé par {author} le {fmtDateTime(t.created_at)}{t.done_at ? <><br />Fait le {fmtDateTime(t.done_at)}</> : null}
              </p>
            </div>
          </div>
          <div className="pied-edition">
            {canDelete && <button type="button" className="lien-danger" onClick={() => { void remove(); }}>Supprimer le ticket</button>}
            <span className="spacer" />
            <span className="small muted">Ctrl + Entrée pour enregistrer</span>
            <Button ghost onClick={async () => { if (await beforeClose()) { saved.current = true; form.current?.closest('dialog')?.close(); } }}>Annuler</Button>
            <Button type="submit" primary noArrow>Enregistrer</Button>
          </div>
        </Form>
      </div>
    </Modal>
  );
}
