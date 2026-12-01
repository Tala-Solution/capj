// Règles métier pures (sans base de données) : offres, modèles de projet, jours ouvrés, courbe d'avancement.
'use strict';

// ---------- Offres (section 10 du cahier des charges) ----------
const PLANS = {
  essai:     { label: 'Essai',     members: 5,  projects: 1,        price: 0 },
  demarrage: { label: 'Démarrage', members: 5,  projects: 3,        price: 19 },
  equipe:    { label: 'Équipe',    members: 15, projects: Infinity, price: 49 },
  structure: { label: 'Structure', members: 30, projects: Infinity, price: 89 },
};
const TRIAL_DAYS = 30;
const READONLY_RETENTION_DAYS = 90;

// Prix annuel : 2 mois offerts.
function planPrice(plan, cycle) {
  const p = PLANS[plan].price;
  return cycle === 'annuel' ? p * 10 : p;
}

// ---------- Règles du jeu par défaut ----------
const DEFAULT_RULES = `Filtre de périmètre
- Un ticket entre dans le périmètre s'il est indispensable à la date cible. Sinon : « Plus tard ».
- Une idée qu'on ne sait pas encore classer va au « Parking ».

Flux
- Pas plus de 2 tickets « En cours » par personne : on finit avant de commencer.
- Un ticket « À tester » est validé par une autre personne que son responsable.

Décisions
- Une question bloquante se tranche en 15 minutes par le décideur du domaine.
- Ce qui est tranché est noté au journal et ne se rediscute pas.

Rituels
- Point quotidien de 10 minutes : hier, aujourd'hui, ce qui bloque.
- Revue hebdomadaire de la courbe : si elle dérape, on sort un ticket du périmètre.`;

// ---------- Modèles de projet (aucun ticket créé) ----------
const BASE_COLUMNS = [
  { name: 'À faire',   in_scope: 1 },
  { name: 'En cours',  in_scope: 1, is_wip: 1 },
  { name: 'À tester',  in_scope: 1, is_wip: 1 },
  { name: 'Fait',      in_scope: 1, is_done: 1 },
  { name: 'Plus tard', in_scope: 0, folded: 1 },
  { name: 'Parking',   in_scope: 0, folded: 1 },
];
const TEMPLATES = {
  vierge: { label: 'Vierge', columns: BASE_COLUMNS, domains: [], types: ['Tâche', 'Problème', 'Amélioration'] },
  logiciel: {
    label: 'Développement logiciel', columns: BASE_COLUMNS,
    domains: ['Produit', 'Front', 'Back', 'Infra', 'Design'],
    types: ['Fonctionnalité', 'Bug', 'Dette technique', 'Amélioration'],
  },
  lancement: {
    label: 'Lancement de produit',
    columns: [{ name: 'À faire', in_scope: 1 }, { name: 'En cours', in_scope: 1, is_wip: 1 }, { name: 'À valider', in_scope: 1, is_wip: 1 }, { name: 'Fait', in_scope: 1, is_done: 1 }, { name: 'Plus tard', in_scope: 0, folded: 1 }, { name: 'Parking', in_scope: 0, folded: 1 }],
    domains: ['Produit', 'Marketing', 'Ventes', 'Support', 'Juridique'],
    types: ['Tâche', 'Livrable', 'Risque'],
  },
  evenement: {
    label: 'Événement',
    columns: [{ name: 'À faire', in_scope: 1 }, { name: 'En cours', in_scope: 1, is_wip: 1 }, { name: 'À confirmer', in_scope: 1, is_wip: 1 }, { name: 'Fait', in_scope: 1, is_done: 1 }, { name: 'Plus tard', in_scope: 0, folded: 1 }, { name: 'Parking', in_scope: 0, folded: 1 }],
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
function easterSunday(y) { // algorithme de Meeus/Jones/Butcher
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(y, month - 1, day));
}
const holidayCache = new Map();
function frenchHolidays(y) {
  if (holidayCache.has(y)) return holidayCache.get(y);
  const e = easterSunday(y);
  const plus = (n) => iso(new Date(e.getTime() + n * 86400000));
  const set = new Set([`${y}-01-01`, plus(1), `${y}-05-01`, `${y}-05-08`, plus(39), plus(50),
    `${y}-07-14`, `${y}-08-15`, `${y}-11-01`, `${y}-11-11`, `${y}-12-25`]);
  holidayCache.set(y, set);
  return set;
}

// ---------- Dates ----------
function iso(d) { return d.toISOString().slice(0, 10); }
function parseDay(s) { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }
function todayIso(now = new Date()) { // date du jour à Paris
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(now);
}
function isWorkday(dayIso, project) {
  const d = parseDay(dayIso);
  const wd = ((d.getUTCDay() + 6) % 7) + 1; // 1 = lundi
  const allowed = String(project.workdays).split(',').map(Number);
  if (!allowed.includes(wd)) return false;
  if (project.exclude_holidays && frenchHolidays(d.getUTCFullYear()).has(dayIso)) return false;
  return true;
}
// Liste des jours ouvrés entre deux dates incluses.
function workdaysBetween(fromIso, toIso, project) {
  const out = [];
  if (fromIso > toIso) return out;
  for (let d = parseDay(fromIso); iso(d) <= toIso; d = new Date(d.getTime() + 86400000)) {
    const s = iso(d);
    if (isWorkday(s, project)) out.push(s);
    if (out.length > 3660) break; // garde-fou
  }
  return out;
}
function daysUntil(targetIso, today) {
  return Math.round((parseDay(targetIso) - parseDay(today)) / 86400000);
}

// ---------- Courbe d'avancement ----------
// tickets : [{ created_at, done_at, in_scope }] ; renvoie restants réels / idéal par jour ouvré.
function burndown(project, tickets, today = todayIso()) {
  const days = workdaysBetween(project.start_date, project.target_date, project);
  const scope = tickets.filter((t) => t.in_scope);
  const total = scope.length;
  const n = days.length;
  const points = days.map((day, i) => {
    const ideal = n > 1 ? +(total * (1 - i / (n - 1))).toFixed(2) : 0;
    let actual = null;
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
  const alert = last2.length === 2 && last2.every((p) => p.actual > p.ideal);
  return { points, total, alert };
}

module.exports = {
  PLANS, TRIAL_DAYS, READONLY_RETENTION_DAYS, planPrice, DEFAULT_RULES, TEMPLATES,
  frenchHolidays, isWorkday, workdaysBetween, daysUntil, todayIso, burndown, iso,
};
