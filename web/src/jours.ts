// Calculs de jours pour les outils publics (dates « AAAA-MM-JJ », jours fériés de France métropolitaine).
import { frenchHolidays } from './util';

const JOUR = 86400000;
const ms = (s: string): number => Date.parse(`${s}T00:00:00Z`);
const iso = (t: number): string => new Date(t).toISOString().slice(0, 10);

export const dateValide = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s) && s >= '1990-01-01' && s <= '2100-12-31' && !Number.isNaN(ms(s));
export const estFerie = (s: string): boolean => frenchHolidays(Number(s.slice(0, 4))).has(s);
// samedi = true : jours ouvrables (du lundi au samedi) ; false : jours ouvrés (du lundi au vendredi).
export function estTravaille(s: string, samedi = false): boolean {
  const j = new Date(ms(s)).getUTCDay();
  return j !== 0 && (samedi || j !== 6) && !estFerie(s);
}
// Décompte entre deux dates incluses.
export function compter(debut: string, fin: string) {
  let ouvres = 0, ouvrables = 0, feries = 0, total = 0;
  for (let t = ms(debut); t <= ms(fin); t += JOUR) {
    const s = iso(t), j = new Date(t).getUTCDay();
    total++;
    if (estTravaille(s)) ouvres++;
    if (estTravaille(s, true)) ouvrables++;
    if (estFerie(s) && j !== 0 && j !== 6) feries++; // fériés qui tombent du lundi au vendredi
  }
  return { ouvres, ouvrables, feries, total };
}
// Date située n jours ouvrés après (n > 0) ou avant (n < 0) une date, qui n'est pas comptée.
export function decaler(depart: string, n: number): string {
  let t = ms(depart), reste = Math.abs(n);
  while (reste > 0) { t += Math.sign(n) * JOUR; if (estTravaille(iso(t))) reste--; }
  return iso(t);
}
// Rétroplanning : chaque étape finit la veille ouvrée de la suivante, la dernière à la date cible.
export function retroplanning(cible: string, etapes: { nom: string; jours: number }[]) {
  let fin = estTravaille(cible) ? cible : decaler(cible, -1);
  const out: { nom: string; jours: number; debut: string; fin: string }[] = [];
  for (const e of [...etapes].reverse()) {
    const debut = decaler(fin, -(e.jours - 1));
    out.unshift({ ...e, debut, fin });
    fin = decaler(debut, -1);
  }
  return out;
}
const premier = (s: string): string => s.replace(/ 1 /, ' 1er '); // « lundi 1er mars »
export const dateLongue = (s: string): string =>
  premier(new Date(ms(s)).toLocaleDateString('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
export const dateMoyenne = (s: string): string =>
  premier(new Date(ms(s)).toLocaleDateString('fr-FR', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'long' }));
