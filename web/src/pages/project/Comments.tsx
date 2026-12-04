// Commentaires d'un ticket (dans l'aperçu) : liste du plus ancien au plus récent, puis zone de saisie.
// Texte simple (retours à la ligne conservés). L'auteur modifie les siens ; l'auteur ou un admin les supprime.
// Ctrl + Entrée envoie. Mises à jour en temps réel : la liste se recharge quand le projet change (version).
import { useRef, useState, type KeyboardEvent } from 'react';
import { api } from '../../api';
import type { TicketComment } from '../../types';
import { useDialogs, Avatar, Button, useLoad, useToast } from '../../ui';
import { fmtDateTime } from '../../util';

export function Comments({ ticketId, canWrite, version, reload }: {
  ticketId: number; canWrite: boolean; version: number; reload: () => Promise<void>;
}) {
  const { toast, showError } = useToast();
  const { confirm } = useDialogs();
  const { data, reload: reloadList } = useLoad(() => api<{ comments: TicketComment[] }>('GET', `/api/tickets/${ticketId}/comments`), [ticketId, version]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: number; body: string } | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  // Après une écriture : la liste, puis le tableau (compteur des cartes).
  const refresh = async () => { reloadList(); await reload(); };
  const send = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try { await api('POST', `/api/tickets/${ticketId}/comments`, { body: text }); setText(''); await refresh(); area.current?.focus(); }
    catch (e) { showError(e); } finally { setBusy(false); }
  };
  const save = async () => {
    if (!editing) return;
    try { await api('PATCH', `/api/comments/${editing.id}`, { body: editing.body }); setEditing(null); await refresh(); } catch (e) { showError(e); }
  };
  const remove = async (id: number) => {
    if (!(await confirm({ title: 'Supprimer ce commentaire ?', confirmLabel: 'Supprimer', danger: true }))) return;
    try { await api('DELETE', `/api/comments/${id}`); toast('Commentaire supprimé.'); await refresh(); } catch (e) { showError(e); }
  };
  const ctrlEnter = (e: KeyboardEvent, action: () => void) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); action(); }
  };

  const list = data?.comments ?? [];
  return (
    <section aria-label="Commentaires">
      <h3>Commentaires{list.length ? ` (${list.length})` : ''}</h3>
      {!data ? <p className="small muted">Chargement…</p> : (
        <ul className="commentaires">
          {list.map((c) => (
            <li key={c.id}>
              <Avatar name={c.author_name ?? '?'} colorKey={c.author_id ?? 0} />
              <div className="commentaire">
                <div className="small"><b>{c.author_name ?? 'Utilisateur supprimé'}</b> <span className="muted">· {fmtDateTime(c.created_at)}{c.updated_at ? ' · modifié' : ''}</span></div>
                {editing?.id === c.id ? (
                  <>
                    <textarea aria-label="Modifier le commentaire" rows={3} value={editing.body} autoFocus maxLength={5000}
                      onChange={(e) => setEditing({ id: c.id, body: e.target.value })} onKeyDown={(e) => ctrlEnter(e, () => { void save(); })} />
                    <div className="row" style={{ gap: 6, marginTop: 6 }}>
                      <Button small primary noArrow onClick={() => { void save(); }}>Enregistrer</Button>
                      <Button small ghost onClick={() => setEditing(null)}>Annuler</Button>
                    </div>
                  </>
                ) : <p className="texte-commentaire">{c.body}</p>}
                {canWrite && editing?.id !== c.id && (c.can_edit || c.can_delete) && (
                  <div className="row actions-commentaire">
                    {c.can_edit && <button type="button" className="lien" onClick={() => setEditing({ id: c.id, body: c.body })}>Modifier</button>}
                    {c.can_delete && <button type="button" className="lien lien-danger" onClick={() => { void remove(c.id); }}>Supprimer</button>}
                  </div>
                )}
              </div>
            </li>
          ))}
          {!list.length && <li className="small muted" style={{ display: 'block' }}>Aucun commentaire.</li>}
        </ul>
      )}
      {canWrite && (
        <div className="nouveau-commentaire">
          <textarea ref={area} aria-label="Écrire un commentaire" rows={2} placeholder="Écrire un commentaire…" value={text} maxLength={5000}
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => ctrlEnter(e, () => { void send(); })} />
          <div className="row" style={{ gap: 8 }}>
            <span className="small muted">Ctrl + Entrée pour envoyer</span>
            <span className="spacer" />
            <Button small primary noArrow disabled={!text.trim() || busy} onClick={() => { void send(); }}>Commenter</Button>
          </div>
        </div>
      )}
    </section>
  );
}
