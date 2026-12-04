// Caps : les étapes datées d'un projet.
// Frise des caps au-dessus du tableau, et fenêtres pour ajouter / modifier / clôturer un cap ou en sortir un ticket.
// Volontairement simple : un cap = un nom et une date. Pas de dépendances, pas de Gantt.
import { Fragment, useState } from 'react';
import { ApiError } from '../../api';
import { api } from '../../api';
import type { Board, Cap, Ticket } from '../../types';
import { useDialogs, Button, Field, Form, Modal, useToast, val } from '../../ui';
import { DatePicker } from '../../DatePicker';
import { fmtDate, plural, todayIso } from '../../util';

type Can = { write: boolean; admin: boolean };

export const openCaps = (board: Board): Cap[] => board.caps.filter((c) => !c.closed_at);

// Clôture d'un cap par rapport à sa date cible : « 6 j avant la cible », « à la date cible », « 2 j après la cible ».
const closedDay = (closedAt: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(closedAt));
export function closingGap(cap: Cap): string {
  if (!cap.closed_at) return '';
  const days = Math.round((Date.parse(`${cap.target_date}T12:00:00Z`) - Date.parse(`${closedDay(cap.closed_at)}T12:00:00Z`)) / 86_400_000);
  return days > 0 ? `${days} j avant la cible` : days < 0 ? `${-days} j après la cible` : 'à la date cible';
}
// Cap ouvert qui suit un cap donné (pour la clôture et la sortie d'un ticket).
export function nextOpenCap(board: Board, capId: number | null): Cap | null {
  const open = openCaps(board);
  const i = open.findIndex((c) => c.id === capId);
  return i >= 0 ? open[i + 1] ?? null : null;
}
export const isDoneTicket = (board: Board, t: Ticket): boolean => !!board.columns.find((c) => c.id === t.column_id)?.is_done;
const daysUntil = (iso: string): number => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${todayIso()}T00:00:00Z`)) / 86400000);
export const countdown = (iso: string): string => { const d = daysUntil(iso); return d >= 0 ? `J-${d}` : `J+${-d}`; };
export const capLabel = (cap: Cap): string => `${cap.name} · ${fmtDate(cap.target_date)}`;
// Jours entre deux dates AAAA-MM-JJ (b - a).
export const daysBetween = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

// ---------- Frise ----------
export function CapsStrip({ board, viewCapId, onSelect, can, reload }: {
  board: Board; viewCapId: number | null; onSelect: (id: number) => void; can: Can; reload: () => Promise<void>;
}) {
  const [editing, setEditing] = useState<Cap | 'new' | null>(null);
  const [closing, setClosing] = useState<Cap | null>(null);
  const write = can.write && !board.read_only;
  return (
    <>
      <div className="caps-strip" role="list" aria-label="Caps du projet">
        {board.caps.map((cap, i) => {
          const target = board.project.target_date;
          const over = cap.target_date > target;
          // Repère « date cible du projet », placé avant le premier cap qui la dépasse.
          const marker = over && (i === 0 || board.caps[i - 1].target_date <= target);
          const state = cap.closed_at ? `✓ Clôturé le ${fmtDate(cap.closed_at)}`
            : cap.active ? `● En cours · ${fmtDate(cap.target_date)} · ${countdown(cap.target_date)}`
              : `À venir · ${fmtDate(cap.target_date)}`;
          const figures = cap.closed_at ? `${plural(cap.done, 'fait')}${cap.left_count ? ` · ${cap.left_count} reporté${cap.left_count > 1 ? 's' : ''}` : ''} · ${closingGap(cap)}`
            : cap.active ? `${cap.done} / ${cap.total} faits` : `${plural(cap.total, "ticket")} prévu${cap.total > 1 ? "s" : ""}`;
          const cls = ['cap-chip', cap.active && 'active', cap.closed_at && 'closed', over && 'depasse', cap.id === viewCapId && 'selected'].filter(Boolean).join(' ');
          return (
            <Fragment key={cap.id}>
              {i > 0 && <span className="cap-link" aria-hidden="true" />}
              {marker && (
                <>
                  <div role="listitem" className="cap-cible" title="Date cible du projet : l'engagement à tenir">
                    <span className="cap-etat">Date cible</span><span className="cap-nom">{fmtDate(target)}</span>
                  </div>
                  <span className="cap-link depasse" aria-hidden="true" />
                </>
              )}
              <div role="listitem" className={cls}>
                <button type="button" className="cap-main" aria-pressed={cap.id === viewCapId} onClick={() => onSelect(cap.id)}
                  title={[cap.description ? `${cap.name} : ${cap.description}` : `Afficher ${cap.name} dans le tableau`, cap.closed_at && `Date cible : ${fmtDate(cap.target_date)}`].filter(Boolean).join('\n')}>
                  <span className="cap-etat">{state}</span>
                  <span className="cap-nom">{cap.name}</span>
                  <span className="cap-chiffres">{figures}</span>
                  {over && <span className="cap-alerte">⚠ {daysBetween(target, cap.target_date)} j après la date cible</span>}
                </button>
                {write && cap.id === viewCapId && (
                  <button type="button" className="icon ghost small cap-edit" aria-label={`Modifier ${cap.name}`} title="Modifier le cap" onClick={() => setEditing(cap)}>✎</button>
                )}
              </div>
            </Fragment>
          );
        })}
        {!board.caps.some((c) => c.target_date > board.project.target_date) && (
          <>
            <span className="cap-link" aria-hidden="true" />
            <div role="listitem" className="cap-cible" title="Date cible du projet : l'engagement à tenir">
              <span className="cap-etat">Date cible</span><span className="cap-nom">{fmtDate(board.project.target_date)}</span>
            </div>
          </>
        )}
        {write && <button type="button" className="cap-add" onClick={() => setEditing('new')}>+ Ajouter un cap</button>}
      </div>
      {editing && (
        <CapDialog board={board} cap={editing === 'new' ? null : editing} reload={reload} onClose={() => setEditing(null)}
          onCloseCap={(cap) => { setEditing(null); setClosing(cap); }} onCreated={onSelect} />
      )}
      {closing && <CloseCapDialog board={board} cap={closing} reload={reload} onClose={() => setClosing(null)} />}
    </>
  );
}

// ---------- Ajouter ou modifier un cap : un nom et une date, rien d'autre ----------
function CapDialog({ board, cap, reload, onClose, onCloseCap, onCreated }: {
  board: Board; cap: Cap | null; reload: () => Promise<void>; onClose: () => void; onCloseCap: (cap: Cap) => void; onCreated: (id: number) => void;
}) {
  const { toast, showError } = useToast();
  const { confirm } = useDialogs();
  const canDelete = !!cap && !cap.closed_at && openCaps(board).length > 1;
  const target = board.project.target_date;
  const [date, setDate] = useState(cap?.target_date ?? '');
  // Alerte « la date d'abord » : ce cap finirait après la date cible du projet.
  const overrun = !!date && date > target && date !== cap?.target_date ? daysBetween(target, date) : 0;
  const remove = async () => {
    if (!cap) return;
    const n = board.tickets.filter((t) => t.cap_id === cap.id).length;
    if (!(await confirm({ title: `Supprimer « ${cap.name} » ?`, message: n ? `Ses ${plural(n, 'ticket')} retourneront en réserve.` : undefined, confirmLabel: 'Supprimer', danger: true }))) return;
    try { await api('DELETE', `/api/caps/${cap.id}`); toast(`${cap.name} supprimé.`); await reload(); onClose(); } catch (e) { showError(e); }
  };
  return (
    <Modal title={cap ? `Modifier ${cap.name}` : 'Nouveau cap'} onClose={onClose}>
      <Form onSubmit={async (f) => {
        const name = val(f, 'name');
        const body = { name, description: val(f, 'description'), ...(cap?.closed_at ? {} : { target_date: val(f, 'target_date') }), ...(overrun ? { confirm_overrun: true } : {}) };
        try {
          if (cap) await api('PATCH', `/api/caps/${cap.id}`, body);
          else { const r = await api<{ id: number }>('POST', `/api/projects/${board.project.id}/caps`, body); onCreated(r.id); }
        } catch (e) {
          if (e instanceof ApiError && e.code === 'CAP_OVERRUN') throw new Error('Ce cap dépasse la date cible du projet : cochez la confirmation.');
          throw e;
        }
        // Décaler la fin du projet est une décision : elle est notée au journal.
        if (overrun) {
          await api('POST', `/api/projects/${board.project.id}/decisions`, {
            text: `${name} finit le ${fmtDate(date)}, ${overrun} jour${overrun > 1 ? 's' : ''} après la date cible du projet (${fmtDate(target)}).`,
            reason: val(f, 'reason'), decider_id: board.me,
          });
        }
        toast(cap ? 'Cap enregistré.' : 'Cap ajouté.');
        await reload();
        onClose();
      }}>
        <Field label="Nom"><input name="name" defaultValue={cap?.name ?? `Cap ${board.caps.length + 1}`} maxLength={80} required autoFocus /></Field>
        <Field label="Description (facultatif)" hint="Ce que ce cap doit livrer, en une ou deux phrases. Elle s'affiche au-dessus du tableau.">
          <textarea name="description" rows={3} maxLength={1000} defaultValue={cap?.description ?? ''} placeholder="Ex. : les demandes sont gérées de bout en bout, pièces jointes comprises." />
        </Field>
        <Field label="Date cible" hint={cap?.closed_at ? `Cap clôturé le ${fmtDate(cap.closed_at)} (${closingGap(cap)}) : sa date cible ne change plus.` : 'Le cap commence au lendemain du cap précédent.'}>
          <DatePicker name="target_date" value={date} onChange={setDate} required disabled={!!cap?.closed_at} min={board.project.start_date} />
        </Field>
        {overrun > 0 && (
          <div className="alerte-depassement" role="alert">
            <p style={{ margin: 0 }}><b>⚠ Ce cap dépasse la date cible du projet de {overrun} jour{overrun > 1 ? 's' : ''}</b> (date cible : {fmtDate(target)}).</p>
            <p className="small" style={{ margin: '4px 0 10px' }}>Pour tenir la date, CapJ conseille de sortir des tickets plutôt que d'ajouter du temps. Si vous décalez quand même, la décision est notée au journal.</p>
            <label className="row small" style={{ gap: 8, alignItems: 'flex-start' }}>
              <input type="checkbox" name="confirm_overrun" required style={{ width: 'auto', marginTop: 2 }} />
              <span>Je décale la fin prévue du projet au {fmtDate(date)}</span>
            </label>
            <Field label="Raison (facultatif)"><input name="reason" maxLength={500} placeholder="Ex. : nouveau besoin client validé" /></Field>
          </div>
        )}
        <div className="row" style={{ marginTop: 8 }}>
          {canDelete && <button type="button" className="lien-danger" onClick={() => { void remove(); }}>Supprimer le cap</button>}
          {cap?.active && <Button ghost onClick={() => onCloseCap(cap)}>Clôturer ce cap…</Button>}
          <span className="spacer" />
          <Button type="submit" primary noArrow>{cap ? 'Enregistrer' : 'Créer le cap'}</Button>
        </div>
      </Form>
    </Modal>
  );
}

// ---------- Clôturer le cap en cours ----------
export function CloseCapDialog({ board, cap, reload, onClose }: { board: Board; cap: Cap; reload: () => Promise<void>; onClose: () => void }) {
  const { toast } = useToast();
  const mine = board.tickets.filter((t) => t.cap_id === cap.id);
  const unfinished = mine.filter((t) => !isDoneTicket(board, t)).length;
  const next = nextOpenCap(board, cap.id);
  return (
    <Modal title={`Clôturer ${cap.name}`} onClose={onClose}>
      <Form onSubmit={async (f) => {
        const dest = val(f, 'dest') || 'backlog';
        await api('POST', `/api/caps/${cap.id}/close`, { unfinished: dest });
        toast(next ? `${cap.name} clôturé. ${next.name} démarre.` : `${cap.name} clôturé.`);
        await reload();
        onClose();
      }}>
        <div className="bilan">
          <div><b>{mine.length - unfinished}</b><span className="small muted">faits</span></div>
          <div><b>{unfinished}</b><span className="small muted">non faits</span></div>
        </div>
        {unfinished > 0 ? (
          <fieldset className="field" style={{ border: 0, padding: 0 }}>
            <legend className="legende">Les {plural(unfinished, 'ticket')} non faits vont :</legend>
            <label className="option-cap"><input type="radio" name="dest" value="next" defaultChecked={!!next} disabled={!next} />
              <span>{next ? <>Au <b>{capLabel(next)}</b> (cap suivant)</> : 'Au cap suivant (aucun cap à venir)'}</span></label>
            <label className="option-cap"><input type="radio" name="dest" value="backlog" defaultChecked={!next} /><span>En <b>réserve</b>, sans date</span></label>
          </fieldset>
        ) : <p className="small">Tous les tickets sont faits. Bravo !</p>}
        {!next && <p className="small muted">Aucun cap à venir : ajoutez-en un pour garder une date à tenir.</p>}
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
          <Button type="submit" primary noArrow>{next ? `Clôturer · ${next.name} démarre` : 'Clôturer le cap'}</Button>
        </div>
      </Form>
    </Modal>
  );
}

// ---------- Sortir un ticket du cap (garde-fou : on tient la date en sortant des tickets) ----------
export function LeaveCapDialog({ board, ticket: t, reload, onClose }: { board: Board; ticket: Ticket; reload: () => Promise<void>; onClose: () => void }) {
  const { toast } = useToast();
  const cap = board.caps.find((c) => c.id === t.cap_id);
  const next = nextOpenCap(board, t.cap_id);
  return (
    <Modal title="Sortir du cap" onClose={onClose}>
      <Form onSubmit={async (f) => {
        const dest = val(f, 'dest') === 'next' && next ? next : null;
        await api('PATCH', `/api/tickets/${t.id}`, { cap_id: dest ? dest.id : null });
        const note = (f.elements.namedItem('journal') as HTMLInputElement | null)?.checked;
        if (note) {
          await api('POST', `/api/projects/${board.project.id}/decisions`, {
            text: `« ${t.title} » sort du ${cap?.name ?? 'cap'}${dest ? ` et passe au ${dest.name}` : ' et retourne en réserve'}.`,
            reason: val(f, 'reason'), decider_id: board.me,
          });
        }
        toast(`« ${t.title} » → ${dest ? dest.name : 'réserve'}${note ? ' · décision notée' : ''}.`);
        await reload();
        onClose();
      }}>
        <p style={{ marginTop: 0 }}>Sortir <b>« {t.title} »</b> du <b>{cap?.name}</b> ?</p>
        <label className="option-cap"><input type="radio" name="dest" value="backlog" defaultChecked /><span><b>Vers la réserve</b><br /><span className="small muted">Sans date, à replanifier plus tard</span></span></label>
        {next && <label className="option-cap"><input type="radio" name="dest" value="next" /><span><b>Vers le {capLabel(next)}</b></span></label>}
        <label className="row small" style={{ gap: 8, margin: '12px 0 6px' }}><input type="checkbox" name="journal" defaultChecked /> Noter dans le journal des décisions</label>
        <Field label="Raison (facultatif)"><input name="reason" placeholder={`Ex. : pour tenir le ${cap ? fmtDate(cap.target_date) : 'cap'}`} maxLength={500} /></Field>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
          <Button type="submit" primary noArrow>Sortir du cap</Button>
        </div>
      </Form>
    </Modal>
  );
}
