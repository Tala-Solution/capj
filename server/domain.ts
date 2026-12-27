// Règles métier pures (sans base de données) : offres, modèles de projet, jours ouvrés, courbe d'avancement.
import type { Cycle, PlanKey } from './types.ts';

// ---------- Offres (section 10 du cahier des charges) ----------
export interface Plan { label: string; members: number; projects: number; price: number }
// Grille du 23 décembre 2026 : offre Gratuit (sans limite de durée), Équipe et Illimité (prix HT par mois).
export const PLANS: Record<PlanKey, Plan> = {
  essai:     { label: 'Gratuit',   members: 3,        projects: 2,        price: 0 },  // ancienne offre, convertie en Gratuit
  demarrage: { label: 'Gratuit',   members: 3,        projects: 2,        price: 0 },
  equipe:    { label: 'Équipe',    members: 15,       projects: Infinity, price: 29 },
  structure: { label: 'Structure', members: 30,       projects: Infinity, price: 29 },  // retirée de la vente le 23 décembre 2026
  illimite:  { label: 'Illimité',  members: Infinity, projects: Infinity, price: 79 },
};
// Offres qui ne se souscrivent plus ; gardées pour lire les anciens abonnements et factures.
const RETIRED_PLANS: PlanKey[] = ['essai', 'structure'];
export const isOfferedPlan = (k: PlanKey): boolean => !RETIRED_PLANS.includes(k);
// Offres payantes (souscrites par carte) ; l'offre Gratuit n'a pas d'abonnement.
// Offre mise en avant (vitrine et page Abonnement) : décision du 23 décembre 2026.
export const RECOMMENDED_PLAN: PlanKey = 'equipe';
export const isPaidPlan = (k: PlanKey): boolean => PLANS[k].price > 0;
export const TRIAL_DAYS = 14; // n'est plus utilisé pour les nouvelles organisations (offre Gratuit depuis le 6 décembre 2026)
export const READONLY_RETENTION_DAYS = 90;
// Rappel avant le renouvellement d'un abonnement annuel : entre 3 mois et 1 mois avant l'échéance
// (information sur la reconduction tacite, art. L215-1 et L215-3 du code de la consommation).
export const RENEWAL_NOTICE_DAYS = 45;

// Fin d'une période d'abonnement : même jour le mois (ou l'année) suivant, borné au dernier jour du mois.
export function addPeriod(fromMs: number, cycle: Cycle): number {
  const d = new Date(fromMs);
  const months = cycle === 'annuel' ? 12 : 1;
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), lastDay));
  return target.getTime();
}
export const isPlanKey = (k: unknown): k is PlanKey => typeof k === 'string' && k in PLANS;

// Prix annuel : 2 mois offerts.
export function planPrice(plan: PlanKey, cycle: Cycle): number {
  const p = PLANS[plan].price;
  return cycle === 'annuel' ? p * 10 : p;
}

// ---------- Règles du jeu par défaut ----------
export const DEFAULT_RULES = `Filtre de périmètre
- Un ticket entre dans un cap s'il est indispensable à sa date cible. Sinon, il reste en réserve.
- Une idée qu'on ne sait pas encore classer reste en réserve.

Flux
- Pas plus de 2 tickets « En cours » par personne : on finit avant de commencer.
- Un ticket « À tester » est validé par une autre personne que son responsable.

Décisions
- Une question bloquante se tranche en 15 minutes par le décideur du domaine.
- Ce qui est tranché est noté au journal et ne se rediscute pas.

Rituels
- Point quotidien de 10 minutes : hier, aujourd'hui, ce qui bloque.
- Revue hebdomadaire de la courbe : si elle dérape, on sort un ticket du cap (il retourne en réserve).`;

// ---------- Modèles de projet (aucun ticket créé) ----------
export interface TemplateColumn { name: string; in_scope: number; is_done?: number; is_wip?: number; folded?: number; wip_limit?: number | null }
export interface Template { label: string; columns: TemplateColumn[]; domains: (string | { name: string; decider_id: number | null })[]; types: string[] }
const BASE_COLUMNS: TemplateColumn[] = [
  { name: 'À faire',   in_scope: 1 },
  { name: 'En cours',  in_scope: 1, is_wip: 1 },
  { name: 'À tester',  in_scope: 1, is_wip: 1 },
  { name: 'Fait',      in_scope: 1, is_done: 1 },
  // Plus de colonnes « Plus tard » ni « Parking » : ce qui n'est pas dans un cap reste dans le backlog.
];
export const TEMPLATES: Record<string, Template> = {
  vierge: { label: 'Vierge', columns: BASE_COLUMNS, domains: [], types: ['Tâche', 'Problème', 'Amélioration'] },
  logiciel: {
    label: 'Développement logiciel', columns: BASE_COLUMNS,
    domains: ['Produit', 'Front', 'Back', 'Infra', 'Design'],
    types: ['Fonctionnalité', 'Bug', 'Dette technique', 'Amélioration'],
  },
  lancement: {
    label: 'Lancement de produit',
    columns: [{ name: 'À faire', in_scope: 1 }, { name: 'En cours', in_scope: 1, is_wip: 1 }, { name: 'À valider', in_scope: 1, is_wip: 1 }, { name: 'Fait', in_scope: 1, is_done: 1 }],
    domains: ['Produit', 'Marketing', 'Ventes', 'Support', 'Juridique'],
    types: ['Tâche', 'Livrable', 'Risque'],
  },
  evenement: {
    label: 'Événement',
    columns: [{ name: 'À faire', in_scope: 1 }, { name: 'En cours', in_scope: 1, is_wip: 1 }, { name: 'À confirmer', in_scope: 1, is_wip: 1 }, { name: 'Fait', in_scope: 1, is_done: 1 }],
    domains: ['Lieu', 'Logistique', 'Programme', 'Communication', 'Budget'],
    types: ['Tâche', 'Réservation', 'Prestataire'],
  },
  marketing: {
    label: 'Marketing', columns: BASE_COLUMNS,
    domains: ['Contenu', 'Réseaux sociaux', 'Publicité', 'E-mailing', 'SEO'],
    types: ['Contenu', 'Campagne', 'Analyse'],
  },
};

// ---------- Jours fériés français ----------
function easterSunday(y: number): Date { // algorithme de Meeus/Jones/Butcher
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(y, month - 1, day));
}
const holidayCache = new Map<number, Set<string>>();
export function frenchHolidays(y: number): Set<string> {
  const cached = holidayCache.get(y);
  if (cached) return cached;
  const e = easterSunday(y);
  const plus = (n: number) => iso(new Date(e.getTime() + n * 86400000));
  const set = new Set([`${y}-01-01`, plus(1), `${y}-05-01`, `${y}-05-08`, plus(39), plus(50),
    `${y}-07-14`, `${y}-08-15`, `${y}-11-01`, `${y}-11-11`, `${y}-12-25`]);
  holidayCache.set(y, set);
  return set;
}

// ---------- Dates ----------
export function iso(d: Date): string { return d.toISOString().slice(0, 10); }
function parseDay(s: string): Date { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }
export function todayIso(now = new Date()): string { // date du jour à Paris
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(now);
}
// Ce qu'il faut savoir d'un projet pour compter ses jours ouvrés.
export interface WorkCalendar { workdays: string; exclude_holidays: number | boolean }
export function isWorkday(dayIso: string, project: WorkCalendar): boolean {
  const d = parseDay(dayIso);
  const wd = ((d.getUTCDay() + 6) % 7) + 1; // 1 = lundi
  const allowed = String(project.workdays).split(',').map(Number);
  if (!allowed.includes(wd)) return false;
  if (project.exclude_holidays && frenchHolidays(d.getUTCFullYear()).has(dayIso)) return false;
  return true;
}
// Liste des jours ouvrés entre deux dates incluses.
export function workdaysBetween(fromIso: string, toIso: string, project: WorkCalendar): string[] {
  const out: string[] = [];
  if (fromIso > toIso) return out;
  for (let d = parseDay(fromIso); iso(d) <= toIso; d = new Date(d.getTime() + 86400000)) {
    const s = iso(d);
    if (isWorkday(s, project)) out.push(s);
    if (out.length > 3660) break; // garde-fou
  }
  return out;
}
export function daysUntil(targetIso: string, today: string): number {
  return Math.round((parseDay(targetIso).getTime() - parseDay(today).getTime()) / 86400000);
}

// ---------- Courbe d'avancement ----------
// tickets : [{ created_at, done_at, in_scope }] ; renvoie restants réels / idéal par jour ouvré.
export interface BurndownTicket { created_at: string; done_at: string | null; in_scope: number | undefined }
export interface BurndownPoint { day: string; ideal: number; actual: number | null }
// end_date : jour de clôture d'un cap. La courbe va jusqu'à ce jour, même après la date cible (l'idéal y reste à zéro)
// ou un jour non ouvré : les tickets finis ce jour-là comptent.
export function burndown(project: WorkCalendar & { start_date: string; target_date: string; end_date?: string }, tickets: BurndownTicket[], today = todayIso()) {
  const end = project.end_date && project.end_date > project.target_date ? project.end_date : project.target_date;
  const days = workdaysBetween(project.start_date, end, project);
  if (end === project.end_date && end >= project.start_date && days.at(-1) !== end) days.push(end);
  const scope = tickets.filter((t) => t.in_scope);
  const total = scope.length;
  const n = days.filter((d) => d <= project.target_date).length; // l'idéal atteint zéro à la date cible
  const points: BurndownPoint[] = days.map((day, i) => {
    const ideal = n > 1 && i < n ? +(total * (1 - i / (n - 1))).toFixed(2) : 0;
    let actual: number | null = null;
    if (day <= today) {
      // Périmètre actuel : un ticket ajouté en cours de route est compté dès le premier jour,
      // ce qui garde la courbe comparable à l'idéal (calculé sur le même total).
      actual = scope.filter((t) => !(t.done_at && t.done_at.slice(0, 10) <= day)).length;
    }
    return { day, ideal, actual };
  });
  // Alerte : courbe réelle au-dessus de l'idéal pendant les 2 derniers jours ouvrés écoulés.
  const past = points.filter((p) => p.actual !== null);
  const last2 = past.slice(-2);
  const alert = last2.length === 2 && last2.every((p) => (p.actual ?? 0) > p.ideal);
  return { points, total, alert };
}

// ---------- Caps ----------
// Un projet avance par caps successifs. Le cap en cours est le premier non clôturé, dans l'ordre des dates :
// c'est lui qui donne le compte à rebours et l'alerte de la courbe d'avancement.
export interface CapLike { id: number; target_date: string; closed_at: string | Date | null }
export function sortCaps<T extends CapLike>(caps: T[]): T[] {
  return [...caps].sort((a, b) => a.target_date.localeCompare(b.target_date) || a.id - b.id);
}
export function activeCap<T extends CapLike>(caps: T[]): T | null {
  return sortCaps(caps).find((c) => !c.closed_at) ?? null;
}
// Jour (à Paris) de la clôture d'un cap.
export const closedDay = (closedAt: string | Date) => todayIso(new Date(closedAt));
export const addDays = (dayIso: string, n: number) => iso(new Date(parseDay(dayIso).getTime() + n * 86400000));
// Début d'un cap : le lendemain de la fin du cap précédent (sa date, ou le jour de sa clôture si elle est plus tôt),
// ou le début du projet pour le premier.
export function capStart(projectStart: string, caps: CapLike[], capId: number): string {
  const sorted = sortCaps(caps);
  const i = sorted.findIndex((c) => c.id === capId);
  if (i <= 0) return projectStart;
  const prev = sorted[i - 1];
  const end = prev.closed_at && closedDay(prev.closed_at) < prev.target_date ? closedDay(prev.closed_at) : prev.target_date;
  const next = addDays(end, 1);
  return next > projectStart ? next : projectStart;
}
