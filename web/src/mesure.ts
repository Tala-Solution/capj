// Signaux envoyés au serveur de CapJ : écrans consultés (compteurs anonymes) et erreurs de l'interface.
// Ni cookie ni identifiant. Voir server/supervision.ts pour ce qui est enregistré.
import { MESURE_ECRANS } from '../../server/reglages';

// En-tête exigé par le serveur ; « keepalive » laisse partir le signal quand la page se ferme.
function envoyer(url: string, corps: object): void {
  void fetch(url, {
    method: 'POST', keepalive: true, credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'capj' }, body: JSON.stringify(corps),
  }).catch(() => {}); // sans conséquence pour l'utilisateur
}

// ---------- Opposition ----------
const CLE = 'capj-sans-mesure';
export function oppose(): boolean {
  try { if (localStorage.getItem(CLE)) return true; } catch { /* stockage refusé */ }
  const n = navigator as Navigator & { globalPrivacyControl?: boolean };
  return n.globalPrivacyControl === true || n.doNotTrack === '1';
}
export function opposer(oui: boolean): void {
  try { if (oui) localStorage.setItem(CLE, '1'); else localStorage.removeItem(CLE); } catch { /* stockage refusé */ }
}

// ---------- Écrans ----------
let chemin: string | null = null;
let premier = true;
let visibleDepuis: number | null = null;

// Temps pendant lequel l'écran était visible, envoyé quand on le quitte ou qu'on passe à un autre onglet.
function envoyerDuree(): void {
  if (chemin === null || visibleDepuis === null) return;
  const secondes = Math.round((performance.now() - visibleDepuis) / 1000);
  visibleDepuis = null;
  if (secondes > 0 && !oppose()) envoyer('/api/mesure', { chemin, secondes });
}
// Arrivée sur le site : d'où vient le visiteur. Un rechargement ou un lien interne n'est pas une arrivée.
function arrivee(): { entree: true; source: string } | null {
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (nav?.type === 'reload') return null;
  let site = '';
  try { site = new URL(document.referrer).hostname; } catch { /* accès direct */ }
  if (site === location.hostname) return null;
  return { entree: true, source: new URLSearchParams(location.search).get('utm_source') || site };
}
export function ecranOuvert(pathname: string): void {
  if (!MESURE_ECRANS || pathname === chemin) return;
  if (premier) {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') envoyerDuree();
      else visibleDepuis = performance.now();
    });
  }
  envoyerDuree();
  chemin = pathname;
  visibleDepuis = document.visibilityState === 'visible' ? performance.now() : null;
  if (!oppose()) envoyer('/api/mesure', { chemin, ...(premier ? arrivee() : null) });
  premier = false;
}

// ---------- Erreurs ----------
// Les refus de l'API (saisie, droits) n'en sont pas, et ses pannes sont déjà notées par le serveur.
const dejaVues = new Set<string>();
export function surveillerErreurs(): void {
  const signaler = (e: unknown) => {
    if (!(e instanceof Error) || e.name === 'AbortError' || 'status' in e) return;
    if (/^(Failed to fetch|Load failed|NetworkError)/.test(e.message)) return; // connexion coupée chez l'utilisateur
    const cle = `${e.name}|${e.message}`;
    if (dejaVues.has(cle) || dejaVues.size >= 10) return; // une fois par page ouverte
    dejaVues.add(cle);
    envoyer('/api/mesure/erreur', { type: e.name, message: e.message, pile: e.stack ?? '', chemin: location.pathname });
  };
  window.addEventListener('error', (e) => signaler(e.error));
  window.addEventListener('unhandledrejection', (e) => signaler(e.reason));
}
