// Création de tickets, deux façons complémentaires (décidé le 2 décembre 2026) :
// A. « + Ajouter » au bas d'une colonne ou du backlog : on crée là où on regarde, la destination se déduit de l'endroit.
// B. Bouton « + Nouveau ticket » (ou touche N) : petite fenêtre pour choisir le cap et le type tout de suite.
// Dans les deux cas, coller plusieurs lignes crée un ticket par ligne.
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api';
import type { Board } from '../../types';
import { Button, Form, Modal, useToast, val } from '../../ui';
import { fmtDate } from '../../util';
import { openCaps } from './Caps';

const titlesOf = (text: string) => text.split('\n').map((s) => s.trim()).filter(Boolean);
const added = (n: number, where: string) => `${n} ticket${n > 1 ? 's' : ''} ajouté${n > 1 ? 's' : ''} ${where}.`;

// ---------- A. Ajout dans la colonne ----------
// Entrée : ajoute et garde le champ ouvert pour le suivant. Échap ou champ vide quitté : referme.
export function InlineAdd({ board, capId, columnId, where, reload, onClose }: {
  board: Board; capId: number | null; columnId: number | null; where: string;
  reload: (flashId?: number) => Promise<void>; onClose: () => void;
}) {
  const { toast, showError } = useToast();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [busy, setBusy] = useState(false);
  const grow = () => { const ta = ref.current; if (ta) { ta.style.height = 'auto'; ta.style.height = `${Math.min(200, ta.scrollHeight + 2)}px`; } };
  useEffect(() => { ref.current?.focus(); }, []);
  const submit = async () => {
    const titles = titlesOf(ref.current?.value ?? '');
    if (!titles.length || busy) return;
    setBusy(true);
    try {
      const r = await api<{ ids: number[] }>('POST', `/api/projects/${board.project.id}/tickets`, { titles, cap_id: capId, ...(columnId ? { column_id: columnId } : {}) });
      if (ref.current) { ref.current.value = ''; grow(); }
      await reload(r.ids[0]);
      // La colonne défile : on montre le ticket qui vient d'être ajouté (en bas de la liste).
      requestAnimationFrame(() => document.querySelector(`[data-ticket="${r.ids.at(-1)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
      if (titles.length > 1) toast(added(titles.length, where));
    } catch (e) { showError(e); } finally { setBusy(false); ref.current?.focus(); }
  };
  return (
    <div className="ajout-colonne">
      <textarea ref={ref} rows={2} aria-label={`Titre du nouveau ticket (${where})`} placeholder="Titre du ticket" maxLength={160 * 200}
        onInput={grow}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void submit(); }
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
        }}
        onBlur={(e) => { if (!e.currentTarget.value.trim() && !e.relatedTarget?.closest('.ajout-colonne')) onClose(); }} />
      <div className="row" style={{ gap: 6 }}>
        <Button primary small noArrow disabled={busy} onClick={() => { void submit(); }}>Ajouter</Button>
        <Button ghost small onClick={onClose}>Annuler</Button>
        <span className="spacer" />
        <span className="small muted">{where}</span>
      </div>
    </div>
  );
}

// ---------- B. Fenêtre « Nouveau ticket » ----------
export function NewTicketDialog({ board, defaultCapId, reload, onClose }: {
  board: Board; defaultCapId: number | null; reload: (flashId?: number) => Promise<void>; onClose: () => void;
}) {
  const { toast } = useToast();
  const another = useRef(false); // « Créer et en ajouter un autre » : la fenêtre reste ouverte
  const caps = openCaps(board);
  const defaultWhere = caps.some((c) => c.id === defaultCapId) ? String(defaultCapId) : '';
  return (
    <Modal title="Nouveau ticket" onClose={onClose} className="nouveau-ticket">
      <Form onSubmit={async (f) => {
        const titles = titlesOf(val(f, 'titles'));
        if (!titles.length) throw new Error('Donnez un titre au ticket.');
        const where = val(f, 'cap');
        const capId = where ? Number(where) : null;
        const type = val(f, 'type'); // boutons radio : valeur du type coché, ou vide
        const r = await api<{ ids: number[] }>('POST', `/api/projects/${board.project.id}/tickets`, { titles, cap_id: capId, type_id: type ? Number(type) : null });
        toast(added(titles.length, capId ? `au ${caps.find((c) => c.id === capId)?.name}` : 'au backlog'));
        await reload(r.ids[0]);
        if (another.current) {
          const ta = f.elements.namedItem('titles') as HTMLTextAreaElement;
          ta.value = ''; ta.focus();
        } else f.closest('dialog')?.close();
      }}>
        <textarea name="titles" rows={2} className="titre-nouveau" aria-label="Titre du ticket" autoFocus required
          placeholder="Titre du ticket · collez une liste pour en créer plusieurs"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !e.shiftKey)) { e.preventDefault(); another.current = false; e.currentTarget.form?.requestSubmit(); }
          }} />
        <fieldset className="field" style={{ border: 0, padding: 0, margin: '14px 0 0' }}>
          <legend className="legende">Où ?</legend>
          <div className="choix">
            {caps.map((c) => (
              <label key={c.id} className="choix-pilule"><input type="radio" name="cap" value={c.id} defaultChecked={defaultWhere === String(c.id)} /><span>{c.name} · {fmtDate(c.target_date)}</span></label>
            ))}
            <label className="choix-pilule"><input type="radio" name="cap" value="" defaultChecked={defaultWhere === ''} /><span>Backlog</span></label>
          </div>
        </fieldset>
        {board.types.length > 0 && (
          <fieldset className="field" style={{ border: 0, padding: 0, margin: '12px 0 0' }}>
            <legend className="legende">Type <span className="small muted" style={{ fontWeight: 400 }}>(facultatif)</span></legend>
            <div className="choix">
              {board.types.map((t) => (
                <label key={t.id} className="choix-pilule"><input type="radio" name="type" value={t.id} /><span>{t.name}</span></label>
              ))}
            </div>
          </fieldset>
        )}
        <div className="row" style={{ marginTop: 18, gap: 8 }}>
          <span className="small muted">Entrée : créer · Maj + Entrée : nouvelle ligne</span>
          <span className="spacer" />
          <Button type="submit" onClick={() => { another.current = true; }}>Créer et en ajouter un autre</Button>
          <Button type="submit" primary noArrow onClick={() => { another.current = false; }}>Créer</Button>
        </div>
      </Form>
    </Modal>
  );
}
