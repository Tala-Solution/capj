// Aperçu d'un ticket en lecture seule, à droite du tableau (clic sur une carte). « Modifier » ouvre la popup d'édition.
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api';
import type { Board, HistoryEntry, Ticket } from '../../types';
import { Avatar, useLoad, useToast } from '../../ui';
import { fmtDateTime } from '../../util';
import { Attachments } from './Attachments';
import { Comments } from './Comments';
import { capLabel, LeaveCapDialog, openCaps } from './Caps';
import { domainClass, statusClass } from './colors';
import { Icon, RichView } from './RichText';

export function describeHistory(e: HistoryEntry): string {
  if (e.field === 'création') return 'a créé le ticket';
  if (e.field === 'suppression') return 'a supprimé le ticket';
  if (e.field === 'restauration') return 'a restauré le ticket';
  if (e.field === 'description' || e.field === 'notes') return 'a modifié la description';
  if (e.field === 'commentaire') return `a commenté : « ${e.new_value ?? ''} »`;
  if (e.field === 'commentaire supprimé') return `a supprimé un commentaire : « ${e.old_value ?? ''} »`;
  if (e.field === 'cap') return `cap : ${e.old_value ?? '—'} → ${e.new_value ?? '—'}`;
  if (e.field === 'pièce jointe') return e.new_value ? `a joint « ${e.new_value} »` : `a retiré « ${e.old_value} »`;
  return `${e.field} : ${e.old_value ?? '—'} → ${e.new_value ?? '—'}`;
}

// Largeur de l'aperçu : réglable en glissant son bord gauche, mémorisée dans ce navigateur.
const LARGEUR_CLE = 'capj.apercu.largeur';
const LARGEUR_MIN = 360, LARGEUR_DEFAUT = 520;
const largeurMax = () => Math.max(LARGEUR_MIN, Math.min(960, Math.round(window.innerWidth * 0.6)));
const borne = (w: number) => Math.round(Math.min(largeurMax(), Math.max(LARGEUR_MIN, w)));
function largeurMemorisee(): number {
  try { const n = Number(localStorage.getItem(LARGEUR_CLE)); return n ? borne(n) : borne(LARGEUR_DEFAUT); } catch { return borne(LARGEUR_DEFAUT); }
}
function memoriserLargeur(w: number): void { try { localStorage.setItem(LARGEUR_CLE, String(w)); } catch { /* stockage indisponible */ } }

// Poignée de redimensionnement : souris (glisser), clavier (flèches), double-clic = largeur par défaut.
function Poignee({ largeur, setLargeur }: { largeur: number; setLargeur: (w: number) => void }) {
  const depart = useRef<{ x: number; w: number } | null>(null);
  const fin = (w: number) => { setLargeur(w); memoriserLargeur(w); };
  return (
    <div className="apercu-poignee" role="separator" aria-orientation="vertical" tabIndex={0}
      aria-label="Largeur de l'aperçu (flèches gauche et droite)" aria-valuemin={LARGEUR_MIN} aria-valuemax={largeurMax()} aria-valuenow={largeur}
      title="Glisser pour élargir · double-clic : largeur par défaut"
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        depart.current = { x: e.clientX, w: largeur };
        document.body.classList.add('redimensionnement');
      }}
      onPointerMove={(e) => { if (depart.current) setLargeur(borne(depart.current.w + depart.current.x - e.clientX)); }}
      onPointerUp={(e) => {
        if (!depart.current) return;
        fin(borne(depart.current.w + depart.current.x - e.clientX));
        depart.current = null;
        document.body.classList.remove('redimensionnement');
      }}
      onDoubleClick={() => fin(borne(LARGEUR_DEFAUT))}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); fin(borne(largeur + 32)); }
        if (e.key === 'ArrowRight') { e.preventDefault(); fin(borne(largeur - 32)); }
      }} />
  );
}

interface Props {
  ticket: Ticket; board: Board; can: { write: boolean; admin: boolean }; version: number;
  reload: () => Promise<void>; onEdit: () => void; onClose: () => void;
}

// Droit de suppression (section 4) : l'admin supprime tout, le collaborateur seulement ses tickets.
// Le serveur vérifie aussi ce droit (RG-05) ; ici on n'affiche pas un bouton interdit (RG-06).
export function canDeleteTicket(t: Ticket, board: Board, can: { write: boolean; admin: boolean }): boolean {
  return can.write && (can.admin || t.author_id === board.me);
}

// Suppression commune à l'aperçu et à la popup d'édition : le ticket part dans la corbeille,
// et un message propose de l'annuler pendant quelques secondes (section 5.5).
export async function deleteTicket(
  t: Ticket, reload: () => Promise<void>,
  toast: ReturnType<typeof useToast>['toast'],
): Promise<void> {
  await api('DELETE', `/api/tickets/${t.id}`);
  await reload();
  toast(`Ticket « ${t.title} » supprimé.`, { action: { label: 'Annuler', run: async () => { await api('POST', `/api/tickets/${t.id}/restore`); await reload(); } } });
}

export function TicketPreview({ ticket: t, board, can, version, reload, onEdit, onClose }: Props) {
  const { toast, showError } = useToast();
  // Suppression en deux clics, sans fenêtre : le bouton demande confirmation sur place pendant 4 secondes.
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false); // fenêtre « Sortir du cap »
  const [largeur, setLargeur] = useState(largeurMemorisee);
  const cap = board.caps.find((c) => c.id === t.cap_id) ?? null;
  const write = can.write && !board.read_only;
  const toCap = async (capId: number) => {
    try { await api('PATCH', `/api/tickets/${t.id}`, { cap_id: capId }); await reload(); toast(`« ${t.title} » → ${board.caps.find((c) => c.id === capId)?.name}`); } catch (e) { showError(e); }
  };
  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(timer);
  }, [confirming]);
  const remove = async () => {
    setBusy(true);
    try {
      await deleteTicket(t, reload, toast);
      onClose();
    } catch (e) { showError(e); setBusy(false); setConfirming(false); }
  };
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
    <aside className="ticket-panel" ref={ref} aria-label={`Aperçu du ticket ${t.title}`} style={{ ['--apercu-largeur' as string]: `${largeur}px` }}>
      <Poignee largeur={largeur} setLargeur={setLargeur} />
      <div className="ticket-panel-contenu">
      <div className="row" style={{ rowGap: 8 }}>
        <span className="surtitre">Ticket #{t.id}</span>
        <span className="spacer" />
        {can.write && (
          <button type="button" className="btn-soft" onClick={onEdit}>
            <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>
            Modifier
          </button>
        )}
        {canDeleteTicket(t, board, can) && (confirming ? (
          <>
            <button type="button" className="btn-danger" disabled={busy} onClick={() => { void remove(); }} autoFocus>Confirmer la suppression</button>
            <button type="button" className="ghost small" onClick={() => setConfirming(false)}>Annuler</button>
          </>
        ) : (
          <button type="button" className="btn-danger-soft" onClick={() => setConfirming(true)}>
            <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /></svg>
            Supprimer
          </button>
        ))}
        <button type="button" className="icon ghost" aria-label="Fermer l'aperçu" title="Fermer (Échap)" onClick={onClose}>✕</button>
      </div>
      <h2>{t.title}</h2>
      <dl className="proprietes">
        <dt>Cap</dt>
        <dd className="row" style={{ gap: 8 }}>
          {cap ? (
            <>
              <b>{capLabel(cap)}</b>
              {cap.closed_at && <span className="pill">clôturé</span>}
              {write && !cap.closed_at && <button type="button" className="lien" onClick={() => setLeaving(true)}>Sortir du cap</button>}
            </>
          ) : (
            <>
              <span className="muted">Réserve (sans date)</span>
              {write && openCaps(board).length > 0 && (
                <select aria-label="Ajouter à un cap" value="" style={{ width: 'auto' }} onChange={(e) => { if (e.target.value) void toCap(Number(e.target.value)); }}>
                  <option value="">Ajouter à un cap…</option>
                  {openCaps(board).map((c) => <option key={c.id} value={c.id}>{capLabel(c)}</option>)}
                </select>
              )}
            </>
          )}
        </dd>
        {cap && <><dt>Colonne</dt><dd><span className={`status ${statusClass(board, col)}`}>{col?.name ?? '—'}</span></dd></>}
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
      <Comments ticketId={t.id} canWrite={write} version={version} reload={reload} />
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
      {leaving && <LeaveCapDialog board={board} ticket={t} reload={reload} onClose={() => setLeaving(false)} />}
      </div>
    </aside>
  );
}
