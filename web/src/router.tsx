// Routeur minimal basé sur l'API History (pas de dépendance supplémentaire).
import { useEffect, useState, type AnchorHTMLAttributes, type MouseEvent } from 'react';

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());
window.addEventListener('popstate', notify);

export function navigate(to: string, replace = false): void {
  if (replace) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  window.scrollTo(0, 0);
  notify();
}

export interface Location { pathname: string; search: URLSearchParams; key: number }

let key = 0;
export function useLocation(): Location {
  const read = (): Location => ({ pathname: location.pathname, search: new URLSearchParams(location.search), key: ++key });
  const [loc, setLoc] = useState<Location>(read);
  useEffect(() => {
    const fn = () => setLoc(read());
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }, []);
  return loc;
}

// Lien interne : navigation sans rechargement (Ctrl/Cmd + clic ouvre un nouvel onglet normalement).
export function Link({ href, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(href);
  };
  return <a href={href} onClick={handle} {...rest} />;
}
