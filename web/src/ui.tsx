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
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactElement<{ id?: string }> }) {
  const id = useId();
  const child = cloneElement(children, { id });
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {child}
      {hint && <div className="small muted">{hint}</div>}
    </div>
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
// beforeClose : appelée avant de fermer (Échap ou ✕) ; renvoyer false garde la fenêtre ouverte (modifications non enregistrées).
export function Modal({ title, onClose, children, className, beforeClose, heading }: {
  title: string; onClose: () => void; children: ReactNode; className?: string; beforeClose?: () => boolean; heading?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const tryClose = () => { if (!beforeClose || beforeClose()) ref.current?.close(); };
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => { if (d?.open) d.close(); };
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onClose={onClose} className={className}
      onCancel={(e) => { if (beforeClose && !beforeClose()) e.preventDefault(); }}>
      <div className="dhead">
        {heading ?? <h2 style={{ margin: 0 }}>{title}</h2>}
        <span className="spacer" />
        <button type="button" className="icon ghost" aria-label="Fermer" onClick={tryClose}>✕</button>
      </div>
      <div className="dbody">{children}</div>
    </dialog>
  );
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
