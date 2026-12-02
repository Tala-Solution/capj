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

// Jours fériés français (mêmes règles que le serveur) : grisés dans le sélecteur de date.
const holidayCache = new Map<number, Set<string>>();
export function frenchHolidays(y: number): Set<string> {
  const cached = holidayCache.get(y);
  if (cached) return cached;
  // Dimanche de Pâques (algorithme de Meeus/Jones/Butcher).
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const easter = Date.UTC(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
  const plus = (n: number) => new Date(easter + n * 86400000).toISOString().slice(0, 10);
  const set = new Set([`${y}-01-01`, plus(1), `${y}-05-01`, `${y}-05-08`, plus(39), plus(50), `${y}-07-14`, `${y}-08-15`, `${y}-11-01`, `${y}-11-11`, `${y}-12-25`]);
  holidayCache.set(y, set);
  return set;
}
