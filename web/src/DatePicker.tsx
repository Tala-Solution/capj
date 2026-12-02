// Sélecteur de date CapJ : remplace le calendrier natif du navigateur dans toute l'application.
// - La valeur (AAAA-MM-JJ) est portée par un champ du formulaire nommé `name` : les formulaires la lisent comme avant.
// - Semaine du lundi au dimanche, en français ; week-ends et jours fériés grisés (jours non ouvrés).
// - Raccourcis pour viser une date sans chercher : aujourd'hui, +1 semaine, +2 semaines, +1 mois.
// - Clavier : flèches (jour, semaine), Pg préc. / Pg suiv. (mois, + Maj : année), Début / Fin (semaine), Entrée, Échap.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { frenchHolidays, todayIso } from './util';

interface Props {
  id?: string; name?: string; defaultValue?: string; value?: string; onChange?: (iso: string) => void;
  required?: boolean; disabled?: boolean; min?: string; max?: string; placeholder?: string; 'aria-label'?: string;
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const JOURS: [string, string][] = [['lu', 'lundi'], ['ma', 'mardi'], ['me', 'mercredi'], ['je', 'jeudi'], ['ve', 'vendredi'], ['sa', 'samedi'], ['di', 'dimanche']];

// ---------- Calcul sur les dates (en UTC pour éviter les décalages d'heure d'été) ----------
const parts = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return { y, m: m - 1, d }; };
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
export const addDays = (iso: string, n: number): string => { const { y, m, d } = parts(iso); return utc(y, m, d + n); };
export function addMonths(iso: string, n: number): string {
  const { y, m, d } = parts(iso);
  const last = new Date(Date.UTC(y, m + n + 1, 0)).getUTCDate(); // le 31 janvier + 1 mois = le 28 ou 29 février
  return utc(y, m + n, Math.min(d, last));
}
const weekday = (iso: string) => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7; // 0 = lundi
const isIso = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
const fmt = (iso: string, long = false) => new Intl.DateTimeFormat('fr-FR', {
  weekday: long ? 'long' : 'short', day: 'numeric', month: long ? 'long' : 'short', year: 'numeric', timeZone: 'UTC',
}).format(new Date(`${iso}T00:00:00Z`));
// « dans 13 jours » : la date d'abord, toujours rapportée à aujourd'hui.
function relative(iso: string): string {
  const n = Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${todayIso()}T00:00:00Z`)) / 86400000);
  if (n === 0) return "aujourd'hui";
  if (n === 1) return 'demain';
  if (n === -1) return 'hier';
  return n > 0 ? `dans ${n} j` : `il y a ${-n} j`;
}

const PRESETS: [string, (today: string) => string][] = [
  ["Aujourd'hui", (t) => t], ['+1 semaine', (t) => addDays(t, 7)], ['+2 semaines', (t) => addDays(t, 14)], ['+1 mois', (t) => addMonths(t, 1)],
];

export function DatePicker({ id, name, defaultValue = '', value: controlled, onChange, required, disabled, min, max, placeholder = 'Choisir une date', 'aria-label': ariaLabel }: Props) {
  const [inner, setInner] = useState(defaultValue);
  const value = controlled ?? inner;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(() => (isIso(value) ? value : todayIso())); // jour qui a le focus dans la grille
  const [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden' });
  const trigger = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);

  const allowed = (iso: string) => !(min && iso < min) && !(max && iso > max);
  const clamp = (iso: string) => (min && iso < min ? min : max && iso > max ? max : iso);
  const close = (refocus = true) => { setOpen(false); if (refocus) trigger.current?.focus(); };
  const choose = (iso: string) => {
    if (!allowed(iso)) return;
    if (controlled === undefined) setInner(iso);
    onChange?.(iso);
    close();
  };
  const openPicker = () => { if (disabled) return; setActive(clamp(isIso(value) ? value : todayIso())); setPos({ visibility: 'hidden' }); setOpen(true); };

  // Fenêtre posée sous le champ (au-dessus s'il manque de place), en position fixe :
  // elle n'est jamais coupée par une popup qui défile.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = trigger.current?.getBoundingClientRect(); const p = pop.current;
      if (!r || !p) return;
      const h = p.offsetHeight, w = p.offsetWidth;
      const top = window.innerHeight - r.bottom < h + 12 && r.top > h + 12 ? r.top - h - 6 : r.bottom + 6;
      setPos({ top, left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) });
    };
    place();
    const onScroll = (e: Event) => { if (!pop.current?.contains(e.target as Node)) place(); };
    window.addEventListener('resize', place);
    window.addEventListener('scroll', onScroll, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', onScroll, true); };
  }, [open]);

  // Clic en dehors : on ferme sans choisir.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!pop.current?.contains(target) && !trigger.current?.contains(target)) close(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);

  // Le focus suit le jour actif.
  useEffect(() => { if (open) pop.current?.querySelector<HTMLButtonElement>(`[data-iso="${active}"]`)?.focus(); }, [open, active]);

  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, () => string> = {
      ArrowLeft: () => addDays(active, -1), ArrowRight: () => addDays(active, 1),
      ArrowUp: () => addDays(active, -7), ArrowDown: () => addDays(active, 7),
      Home: () => addDays(active, -weekday(active)), End: () => addDays(active, 6 - weekday(active)),
      PageUp: () => addMonths(active, e.shiftKey ? -12 : -1), PageDown: () => addMonths(active, e.shiftKey ? 12 : 1),
    };
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; } // ne ferme pas la popup qui contient le champ
    const move = moves[e.key];
    if (!move || !(e.target as HTMLElement).dataset.iso) return;
    e.preventDefault();
    setActive(move());
  };

  // Grille du mois du jour actif : 6 semaines, toujours la même hauteur.
  const { y, m } = parts(active);
  const first = utc(y, m, 1);
  const start = addDays(first, -weekday(first));
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const holidays = new Set([...frenchHolidays(y - 1), ...frenchHolidays(y), ...frenchHolidays(y + 1)]);
  const today = todayIso();

  return (
    <span className="dp">
      <button ref={trigger} type="button" id={id} className={`dp-champ${open ? ' ouvert' : ''}`} disabled={disabled}
        aria-haspopup="dialog" aria-expanded={open} aria-label={ariaLabel ? `${ariaLabel} : ${isIso(value) ? fmt(value, true) : 'aucune date'}` : undefined}
        onClick={() => (open ? close() : openPicker())}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); openPicker(); } }}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4.5" width="18" height="16.5" rx="3" /><path d="M3 9.5h18M8 2.5v4M16 2.5v4" /></svg>
        {isIso(value) ? <span className="dp-texte">{fmt(value)}</span> : <span className="dp-texte dp-vide">{placeholder}</span>}
        {isIso(value) && !disabled && <span className="dp-relatif">{relative(value)}</span>}
      </button>
      {/* Champ du formulaire (invisible) : porte la valeur et le caractère obligatoire. */}
      <input className="dp-valeur" name={name} value={value} required={required} disabled={disabled} tabIndex={-1} aria-hidden="true"
        onChange={() => {}} onInvalid={() => trigger.current?.focus()} />

      {open && (
        <div ref={pop} className="dp-pop" role="dialog" aria-label="Choisir une date" style={pos} onKeyDown={onGridKey}>
          <div className="dp-entete">
            <button type="button" className="dp-nav" aria-label="Mois précédent" onClick={() => setActive(addMonths(active, -1))}>‹</button>
            <span className="dp-mois" aria-live="polite">{MOIS[m]} {y}</span>
            <button type="button" className="dp-nav" aria-label="Mois suivant" onClick={() => setActive(addMonths(active, 1))}>›</button>
          </div>
          <table className="dp-grille" role="grid" aria-label={`${MOIS[m]} ${y}`}>
            <thead><tr>{JOURS.map(([s, l]) => <th key={s} scope="col" abbr={l}>{s}</th>)}</tr></thead>
            <tbody>
              {[0, 1, 2, 3, 4, 5].map((w) => (
                <tr key={w}>
                  {days.slice(w * 7, w * 7 + 7).map((iso, i) => {
                    const holiday = holidays.has(iso);
                    const cls = ['dp-jour', parts(iso).m !== m && 'hors-mois', (i >= 5 || holiday) && 'non-ouvre', iso === today && 'aujourdhui', iso === value && 'choisi'].filter(Boolean).join(' ');
                    return (
                      <td key={iso} role="gridcell" aria-selected={iso === value}>
                        <button type="button" className={cls} data-iso={iso} tabIndex={iso === active ? 0 : -1} disabled={!allowed(iso)}
                          aria-label={`${fmt(iso, true)}${holiday ? ', jour férié' : ''}${iso === today ? ", aujourd'hui" : ''}`}
                          aria-current={iso === today ? 'date' : undefined} title={holiday ? 'Jour férié' : undefined}
                          onClick={() => choose(iso)}>
                          {parts(iso).d}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="dp-raccourcis">
            {PRESETS.map(([label, f]) => {
              const iso = f(today);
              return <button key={label} type="button" className="dp-puce" disabled={!allowed(iso)} title={fmt(iso, true)} onClick={() => choose(iso)}>{label}</button>;
            })}
            {!required && isIso(value) && (
              <button type="button" className="dp-puce dp-effacer" onClick={() => { if (controlled === undefined) setInner(''); onChange?.(''); close(); }}>Effacer</button>
            )}
          </div>
        </div>
      )}
    </span>
  );
}
