// Petits utilitaires d'affichage (dates en français, initiales).

export const initials = (name = '?'): string =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

// Le serveur renvoie des dates « AAAA-MM-JJ » ou ISO 8601 ; on gère aussi l'ancien format « AAAA-MM-JJ HH:MM:SS ».
function toDate(s: string): Date {
  if (s.length === 10) return new Date(`${s}T12:00:00`);
  const iso = s.replace(' ', 'T');
  return new Date(iso.includes('Z') || /[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
}
export const fmtDate = (s?: string | null): string =>
  s ? toDate(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
export const fmtDateTime = (s?: string | null): string =>
  s ? toDate(s).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
export const fmtTs = (ms: number): string =>
  new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
export const todayIso = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
export const plural = (n: number, word: string): string => `${n} ${word}${n > 1 ? 's' : ''}`;
export const fmtSize = (bytes: number): string =>
  bytes < 1024 ? `${bytes} o` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} Ko` : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;
