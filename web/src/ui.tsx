// Composants d'interface communs : boutons, champs, formulaires, fenêtres, notifications.
import {
  cloneElement, createContext, useCallback, useContext, useEffect, useId, useRef, useState,
  type ButtonHTMLAttributes, type CSSProperties, type FormEvent, type ReactElement, type ReactNode,
} from 'react';
import { initials } from './util';

// ---------- Flèche des boutons d'action (le chevron s'allonge au survol, comme sur tala-solution.com) ----------
export function Arrow() {
  return (
    <svg className="fleche" aria-hidden="true" width="15" height="15" viewBox="0 0 24 24">
      <path className="trait" d="M4 12h14" />
      <path className="chevron" d="M12 6l6 6-6 6" />
    </svg>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean; danger?: boolean; ghost?: boolean; small?: boolean; noArrow?: boolean };
export function Button({ primary, danger, ghost, small, noArrow, className, children, type = 'button', ...rest }: ButtonProps) {
  const cls = [primary && 'primary', danger && 'danger', ghost && 'ghost', small && 'small', className].filter(Boolean).join(' ');
  const label = typeof children === 'string' ? children : '';
  return (
    <button type={type} className={cls || undefined} {...rest}>
      {children}
      {primary && !noArrow && !label.startsWith('+') && <Arrow />}
    </button>
  );
}

// Petit intitulé de section : trait dégradé + majuscules violettes.
export const Pastille = ({ children }: { children: ReactNode }) => <div className="pastille">{children}</div>;
// Avatar : initiales sur une couleur de la palette, stable pour une même personne (colorKey = identifiant).
export const Avatar = ({ name, online, title, colorKey }: { name?: string; online?: boolean; title?: string; colorKey?: number }) => (
  <span className={`avatar c${(colorKey ?? 0) % 4}${online ? ' online' : ''}`} title={title}>{initials(name)}</span>
);
export function Progress({ pct, label }: { pct: number; label: string }) {
  return (
    <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

// ---------- Champ avec libellé relié (accessibilité) ----------
// help : texte d'aide affiché dans une info-bulle (survol, focus clavier ou toucher) à côté du libellé.
export function Field({ label, hint, help, children }: { label: string; hint?: string; help?: ReactNode; children: ReactElement<{ id?: string }> }) {
  const id = useId();
  const child = cloneElement(children, { id });
  return (
    <div className="field">
      <span className="field-label"><label htmlFor={id}>{label}</label>{help && <Aide label={label}>{help}</Aide>}</span>
      {child}
      {hint && <div className="small muted">{hint}</div>}
    </div>
  );
}

// ---------- Info-bulle d'aide : un petit « ? » qui explique une option ----------
// S'ouvre au survol, au focus clavier et au toucher (clic) ; Échap la referme. Lue par les lecteurs d'écran (aria-describedby).
export function Aide({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <span className={`aide${open ? ' ouverte' : ''}`} onMouseLeave={() => setOpen(false)}>
      <button type="button" className="aide-bouton" aria-label={`Aide : ${label}`} aria-describedby={id} aria-expanded={open}
        onClick={() => setOpen((o) => !o)} onBlur={() => setOpen(false)} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>?</button>
      <span role="tooltip" id={id} className="aide-bulle">{children}</span>
    </span>
  );
}

// ---------- Formulaire : gère l'attente et affiche l'erreur renvoyée par le serveur ----------
export const val = (form: HTMLFormElement, name: string): string => {
  const el = form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
  return el ? el.value : '';
};
export const checked = (form: HTMLFormElement, name: string): boolean =>
  !!(form.elements.namedItem(name) as HTMLInputElement | null)?.checked;

export function Form({ onSubmit, children, className, style }: {
  onSubmit: (form: HTMLFormElement) => Promise<void> | void; children: ReactNode; className?: string; style?: CSSProperties;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setError(null);
    setBusy(true);
    try { await onSubmit(form); } catch (ex) { setError(ex instanceof Error ? ex.message : String(ex)); } finally { setBusy(false); }
  };
  return (
    <form noValidate onSubmit={submit} className={className} style={style} aria-busy={busy}>
      {error && <div className="error" role="alert">{error}</div>}
      {children}
    </form>
  );
}

// ---------- Fenêtre modale (élément <dialog> natif : focus et touche Échap gérés par le navigateur) ----------
// beforeClose : appelée avant de fermer (Échap ou ✕) ; renvoyer false (ou une promesse de false) garde la fenêtre
// ouverte (modifications non enregistrées). Elle peut ouvrir une confirmation de l'application.
export function Modal({ title, onClose, children, className, beforeClose, heading }: {
  title: string; onClose: () => void; children: ReactNode; className?: string;
  beforeClose?: () => boolean | Promise<boolean>; heading?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const tryClose = async () => { if (!beforeClose || await beforeClose()) ref.current?.close(); };
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => { if (d?.open) d.close(); };
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onClose={onClose} className={className}
      onCancel={(e) => { if (beforeClose) { e.preventDefault(); void tryClose(); } }}>
      <div className="dhead">
        {heading ?? <h2 style={{ margin: 0 }}>{title}</h2>}
        <span className="spacer" />
        <button type="button" className="icon ghost" aria-label="Fermer" onClick={() => void tryClose()}>✕</button>
      </div>
      <div className="dbody">{children}</div>
    </dialog>
  );
}

// ---------- Confirmations et questions de l'application (à la place de confirm() / prompt() du navigateur) ----------
// const { confirm, ask } = useDialogs();
// if (!(await confirm({ title: 'Supprimer ce ticket ?', message: '…', confirmLabel: 'Supprimer', danger: true }))) return;
// const url = await ask({ title: 'Ajouter un lien', label: 'Adresse', placeholder: 'https://…' });
interface ConfirmOptions { title: string; message?: ReactNode; confirmLabel?: string; cancelLabel?: string; danger?: boolean }
interface AskOptions { title: string; label: string; placeholder?: string; initial?: string; confirmLabel?: string; type?: string }
type Pending =
  | { kind: 'confirm'; opts: ConfirmOptions; resolve: (ok: boolean) => void }
  | { kind: 'ask'; opts: AskOptions; resolve: (value: string | null) => void };
const DialogContext = createContext<{ confirm: (o: ConfirmOptions) => Promise<boolean>; ask: (o: AskOptions) => Promise<string | null> } | null>(null);

export function DialogProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<Pending[]>([]);
  const confirm = useCallback((opts: ConfirmOptions) => new Promise<boolean>((resolve) => setQueue((q) => [...q, { kind: 'confirm', opts, resolve }])), []);
  const ask = useCallback((opts: AskOptions) => new Promise<string | null>((resolve) => setQueue((q) => [...q, { kind: 'ask', opts, resolve }])), []);
  const current = queue[0];
  const done = (value: boolean | string | null) => {
    if (!current) return;
    if (current.kind === 'confirm') current.resolve(value === true);
    else current.resolve(typeof value === 'string' ? value : null);
    setQueue((q) => q.slice(1));
  };
  return (
    <DialogContext.Provider value={{ confirm, ask }}>
      {children}
      {current && <AppDialog key={queue.length + current.opts.title} pending={current} onDone={done} />}
    </DialogContext.Provider>
  );
}

function AppDialog({ pending, onDone }: { pending: Pending; onDone: (value: boolean | string | null) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const answered = useRef(false);
  const id = useId();
  const answer = (v: boolean | string | null) => { if (answered.current) return; answered.current = true; ref.current?.close(); onDone(v); };
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  const o = pending.opts;
  return (
    <dialog ref={ref} className="confirmation" aria-labelledby={`${id}-t`} aria-describedby={pending.kind === 'confirm' && o && (o as ConfirmOptions).message ? `${id}-m` : undefined}
      onCancel={(e) => { e.preventDefault(); answer(pending.kind === 'confirm' ? false : null); }}>
      <form method="dialog" className="dbody stack" onSubmit={(e) => {
        e.preventDefault();
        if (pending.kind === 'confirm') answer(true);
        else answer(String(new FormData(e.currentTarget).get('valeur') ?? '').trim());
      }}>
        <h2 id={`${id}-t`} style={{ margin: 0 }}>{o.title}</h2>
        {pending.kind === 'confirm' && pending.opts.message && <div id={`${id}-m`} className="muted">{pending.opts.message}</div>}
        {pending.kind === 'ask' && (
          <div className="field"><label htmlFor={`${id}-v`}>{pending.opts.label}</label>
            <input id={`${id}-v`} name="valeur" type={pending.opts.type ?? 'text'} defaultValue={pending.opts.initial} placeholder={pending.opts.placeholder} autoFocus required /></div>
        )}
        <div className="row confirmation-actions">
          <Button ghost noArrow onClick={() => answer(pending.kind === 'confirm' ? false : null)}>{(o as ConfirmOptions).cancelLabel ?? 'Annuler'}</Button>
          <Button type="submit" primary={!(o as ConfirmOptions).danger} danger={(o as ConfirmOptions).danger} noArrow autoFocus={pending.kind === 'confirm'}>
            {o.confirmLabel ?? (pending.kind === 'confirm' ? 'Confirmer' : 'Valider')}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
export function useDialogs() {
  const ctx = useContext(DialogContext);
  if (!ctx) throw new Error('DialogProvider manquant');
  return ctx;
}

// ---------- Notifications (« toasts ») ----------
interface ToastAction { label: string; run: () => void }
interface ToastItem { id: number; message: string; kind: '' | 'warn' | 'err'; action?: ToastAction }
type ToastFn = (message: string, opts?: { kind?: '' | 'warn' | 'err'; action?: ToastAction; duration?: number }) => void;
const ToastContext = createContext<{ toast: ToastFn; showError: (e: unknown) => void } | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const remove = useCallback((id: number) => setItems((l) => l.filter((t) => t.id !== id)), []);
  const toast = useCallback<ToastFn>((message, { kind = '', action, duration = 5000 } = {}) => {
    const id = Date.now() + Math.random();
    setItems((l) => [...l, { id, message, kind, action }]);
    setTimeout(() => remove(id), duration);
  }, [remove]);
  const showError = useCallback((e: unknown) => toast(e instanceof Error ? e.message : String(e), { kind: 'err', duration: 7000 }), [toast]);
  return (
    <ToastContext.Provider value={{ toast, showError }}>
      {children}
      <div id="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            <span className="spacer">{t.message}</span>
            {t.action && <button type="button" onClick={() => { remove(t.id); t.action!.run(); }}>{t.action.label}</button>}
            <button type="button" className="ghost" aria-label="Fermer" onClick={() => remove(t.id)}>×</button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('ToastProvider manquant');
  return ctx;
}

// ---------- Chargement de données : état « chargement / erreur / données » ----------
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: Error; loading: boolean }>({ loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    load().then((data) => alive && setState({ data, loading: false }), (error: Error) => alive && setState({ error, loading: false }));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { ...state, reload: () => setTick((t) => t + 1) };
}

export const Loading = () => <p className="muted" role="status">Chargement…</p>;
