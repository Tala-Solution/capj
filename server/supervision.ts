// Supervision interne : usage de CapJ, activité des comptes, erreurs et alertes par e-mail.
// Règle : des compteurs, jamais un historique par personne. Un écran vu ajoute 1 à un total du jour ; rien n'est relié
// à un compte. La seule donnée par compte est la date de sa dernière activité.
// Affichée dans la console propriétaire. Accès : comptes listés dans SUPERVISION_EMAILS (équipe CapJ), à ne pas confondre avec les admins des organisations clientes.
import crypto from 'node:crypto';
import path from 'node:path';
import type { Db } from './db.ts';
import { addDays, todayIso } from './domain.ts';
import type { UserRow } from './types.ts';

export type Signaler = (erreur: unknown, origine: string) => Promise<void>;
export interface SupervisionDeps {
  db: Db;
  now: () => number;
  emails: string[];                                             // comptes propriétaires, exclus des statistiques
  reglages: () => Promise<{ alertes: string[]; mesure_ecrans: boolean }>; // console propriétaire ; ne doit pas échouer
  baseUrl: string;
  mesureEcrans: boolean;
  estPagePublique: (chemin: string) => boolean;
  envoyer: (a: string, objet: string, texte: string) => Promise<void>; // attend la fin de l'envoi
}

const JOUR = 86400000;
const RACINE = path.join(import.meta.dirname, '..');
const ACTIVITE_MS = 5 * 60 * 1000;     // précision de la dernière activité
const GARDE_USAGE_JOURS = 760;         // 25 mois
const GARDE_ERREURS_JOURS = 90;        // après leur dernière apparition
const MAX_ERREURS = 1000;              // erreurs différentes gardées
const MAX_SOURCES_PAR_JOUR = 200;
const ETAPES = 5;                     // écrans successifs affichés dans le parcours
const MAX_ETAPE = 50;                  // les écrans suivants sont comptés au même rang
const RAPPEL_MS = JOUR;                // une erreur qui continue est rappelée une fois par jour
const MAX_ALERTES_PAR_HEURE = 10;

// Actions clés, comptées quand la route a réussi (interface, Claude ou ChatGPT).
const ACTIONS: Record<string, string> = {
  'POST /api/auth/signup': 'Compte créé',
  'POST /api/orgs': 'Organisation créée',
  'POST /api/projects': 'Projet créé',
  'POST /api/projects/:id/tickets': 'Ticket créé',
  'POST /api/projects/:id/decisions': 'Décision notée',
  'POST /api/caps/:id/close': 'Cap clôturé',
  'POST /api/org/invitations': 'Membre invité',
  'POST /api/invitations/:token/accept': 'Invitation acceptée',
  'POST /api/org/billing/subscribe': 'Offre choisie',
  'POST /api/org/billing/cancel': 'Abonnement résilié',
};

const ECRANS_APP = /^\/(connexion|inscription|mot-de-passe-oublie|reinitialiser|invitation|autoriser|bienvenue|equipe|abonnement|profil|corbeille)$/;
const ONGLETS = /^\/projets\/\d+(?:\/(tableau|pilotage|decisions|regles|reglages))?$/;

// Une valeur saisie ou une adresse e-mail peut figurer dans un message d'erreur. Les noms de propriétés cités par
// JavaScript (« reading 'id' ») sont gardés : ils viennent du code.
export function masquer(type: string, message: string): string {
  const sansMail = message.replace(/[^\s@<>"']+@[^\s@<>"']+/g, '…@…').replace(/(https?:\/\/[^\s?#]+)[?#]\S*/g, '$1');
  const net = /^(TypeError|ReferenceError)$/.test(type) ? sansMail : sansMail.replace(/"[^"]*"|'[^']*'|«[^»]*»/g, '"…"');
  return net.slice(0, 500);
}
// Pile : seulement les lignes d'appel (la première ligne répète le message), sans paramètres d'adresse.
export function nettoyerPile(pile: string): string {
  return pile.split('\n').filter((l) => /^\s*at |@.*:\d+:\d+/.test(l)).slice(0, 25)
    .map((l) => l.trim().replaceAll(`file://${RACINE}/`, '').replaceAll(`${RACINE}/`, '').replace(/[?#][^\s):]*/g, '').slice(0, 300)).join('\n');
}
function empreinte(source: string, type: string, message: string, pile: string): string {
  // Premier appel dans notre code, sans numéro de ligne ni empreinte de fichier : stable d'une version à l'autre.
  const appel = pile.split('\n').find((l) => !/node_modules|node:/.test(l)) ?? '';
  const stable = appel.replace(/:\d+:\d+/g, '').replace(/-[\w-]{8}\.js/g, '.js');
  return crypto.createHash('sha256').update([source, type, message.replace(/\d+/g, '#'), stable].join('|')).digest('hex');
}

const appareilDe = (ua: string): string => (/ipad|tablet|android(?!.*mobile)/i.test(ua) ? 'tablette' : /mobi|iphone/i.test(ua) ? 'mobile' : 'ordinateur');
const ROBOT = /bot|crawl|spider|headless|preview|lighthouse/i;
// Lundi de la semaine (« AAAA-MM-JJ »).
const lundi = (jour: string): string => addDays(jour, -((new Date(`${jour}T12:00:00Z`).getUTCDay() + 6) % 7));

// Limite simple par minute, tous visiteurs confondus : aucune adresse IP n'est gardée.
function limite(max: number, now: () => number, duree = 60_000): () => boolean {
  let debut = 0, n = 0;
  return () => {
    if (now() - debut >= duree) { debut = now(); n = 0; }
    return ++n <= max;
  };
}

export function createSupervision({ db, now, emails, reglages, baseUrl, mesureEcrans, estPagePublique, envoyer }: SupervisionDeps) {
  const { one, all, run } = db;
  const jourDe = (ms = now()) => todayIso(new Date(ms));
  const autorise = (u: UserRow | null): boolean => !!u && !!u.email_verified && emails.includes(u.email.toLowerCase());
  // Comptes de l'équipe : exclus des statistiques.
  const equipe = emails.join(',');
  const HORS_EQUIPE = "NOT (lower(u.email) = ANY(string_to_array(?, ',')))";

  // ---------- Alertes ----------
  // Sans propriétaire déclaré, la supervision est coupée : aucune alerte.
  const destinataires = async (): Promise<string[]> => { const { alertes } = await reglages(); return emails.length && alertes.length ? alertes : emails; };
  const placeAlerte = limite(MAX_ALERTES_PAR_HEURE, now, 3600_000);
  async function alerter(objet: string, texte: string): Promise<void> {
    const a = await destinataires();
    if (!a.length || !placeAlerte()) return;
    await Promise.all(a.map((a) => envoyer(a, objet, texte).catch((e) => console.error('Alerte non envoyée :', (e as Error).message))));
  }
  let basePerdue = -Infinity; // dernière alerte « base injoignable »

  // ---------- Erreurs ----------
  async function noter(source: 'serveur' | 'navigateur', type: string, message: string, pile: string, origine: string): Promise<void> {
    const cle = empreinte(source, type, message, pile);
    const connue = await one('SELECT 1 AS ok FROM erreurs WHERE empreinte = ?', cle);
    if (!connue && Number((await one<{ n: number }>('SELECT COUNT(*) n FROM erreurs'))?.n) >= MAX_ERREURS) return;
    const e = (await one<{ id: number; n: number }>(`INSERT INTO erreurs (empreinte, source, type, message, pile, origine, premiere, derniere) VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT (empreinte) DO UPDATE SET n = erreurs.n + 1, derniere = excluded.derniere, origine = excluded.origine, pile = excluded.pile, resolue_le = NULL
      RETURNING id, n`, cle, source, type, message, pile, origine, now(), now()))!;
    // Une seule alerte par erreur et par jour, même si plusieurs requêtes échouent en même temps.
    const r = await run('UPDATE erreurs SET alerte_le = ? WHERE id = ? AND (alerte_le IS NULL OR alerte_le < ?)', now(), e.id, now() - RAPPEL_MS);
    if (!r.changes) return;
    await alerter(`CapJ : ${e.n > 1 ? 'une erreur continue' : 'nouvelle erreur'} (${source})`,
      `${type} : ${message}\n\nOù : ${origine}\nNombre de fois : ${e.n}\n\n${pile.split('\n').slice(0, 5).join('\n')}\n\nDétail : ${baseUrl}/console/supervision\n\nUne erreur est signalée à sa première apparition, puis une fois par jour tant qu'elle continue.`);
  }
  const placeServeur = limite(120, now);
  const signaler: Signaler = async (erreur, origine) => {
    if (!placeServeur()) return;
    const e = erreur instanceof Error ? erreur : new Error(String(erreur));
    const code = (e as { code?: unknown }).code;
    const type = typeof code === 'string' ? `${e.name} ${code}` : e.name;
    const message = masquer(type, e.message);
    try { await noter('serveur', type, message, nettoyerPile(e.stack ?? ''), origine); } catch (panne) {
      console.error('Erreur non enregistrée :', (panne as Error).message);
      if (now() - basePerdue < 3600_000) return;
      basePerdue = now();
      await alerter('CapJ : base de données injoignable', `CapJ ne peut plus écrire dans sa base.\n\nCause : ${masquer('', (panne as Error).message)}\nErreur d'origine : ${type} : ${message}\nOù : ${origine}`);
    }
  };

  const placeNavigateur = limite(60, now);
  async function erreurNavigateur(corps: Record<string, unknown>): Promise<void> {
    if (!placeNavigateur()) return;
    const type = String(corps.type ?? 'Error').replace(/[^\w.]/g, '').slice(0, 60) || 'Error';
    await noter('navigateur', type, masquer(type, String(corps.message ?? '').slice(0, 2000)), nettoyerPile(String(corps.pile ?? '').slice(0, 8000)), ecranDe(String(corps.chemin ?? ''), true) ?? 'page inconnue');
  }

  // ---------- Écrans consultés ----------
  // Adresse généralisée ; null : adresse inconnue, non comptée.
  function ecranDe(chemin: string, connecte: boolean): string | null {
    if (chemin === '/') return connecte ? '/projets' : '/';
    const onglet = ONGLETS.exec(chemin);
    if (onglet) return `/projets/:id/${onglet[1] ?? 'tableau'}`;
    if (ECRANS_APP.test(chemin)) return chemin;
    return /^\/[a-z0-9-]+$/.test(chemin) && estPagePublique(chemin) ? chemin : null;
  }
  // Un écran de plus dans une visite : « Accueil → Tarifs, 2e écran ». Rien ne relie deux passages entre eux.
  async function passage(corps: Record<string, unknown>, connecte: boolean, jour: string): Promise<void> {
    const arrivee = corps.entree === true;
    if (!arrivee && typeof corps.precedent !== 'string') return; // page rechargée : déjà comptée
    const rang = Math.floor(Number(corps.etape));
    const etape = arrivee ? 1 : rang >= 2 ? Math.min(rang, MAX_ETAPE) : 0;
    const de = arrivee ? '' : ecranDe(String(corps.precedent), connecte) ?? 'autre';
    const vers = ecranDe(String(corps.chemin ?? ''), connecte) ?? 'autre';
    await run('INSERT INTO usage_passages (jour, etape, de, vers, n) VALUES (?,?,?,?,1) ON CONFLICT (jour, etape, de, vers) DO UPDATE SET n = usage_passages.n + 1', jour, etape, de, vers);
  }
  const placeEcran = limite(1200, now);
  async function ecran(corps: Record<string, unknown>, user: UserRow | null, agent: string): Promise<void> {
    if (!mesureEcrans || ROBOT.test(agent) || autorise(user) || !placeEcran() || !(await reglages()).mesure_ecrans) return;
    const jour = jourDe();
    if (corps.secondes === undefined) await passage(corps, !!user, jour);
    const nom = ecranDe(String(corps.chemin ?? ''), !!user);
    if (!nom) return;
    const appareil = appareilDe(agent), connecte = user ? 1 : 0;
    const secondes = Math.min(1800, Math.max(0, Math.round(Number(corps.secondes) || 0)));
    const vue = corps.secondes === undefined ? 1 : 0;
    await run(`INSERT INTO usage_ecrans (jour, ecran, connecte, appareil, vues, secondes) VALUES (?,?,?,?,?,?)
      ON CONFLICT (jour, ecran, connecte, appareil) DO UPDATE SET vues = usage_ecrans.vues + excluded.vues, secondes = usage_ecrans.secondes + excluded.secondes`, jour, nom, connecte, appareil, vue, secondes);
    if (!vue || corps.entree !== true) return;
    let source = String(corps.source ?? '').toLowerCase().replace(/^www\./, '');
    if (!/^[a-z0-9][a-z0-9._-]{0,60}$/.test(source)) source = 'direct';
    const jourSource = (await one<{ n: number; deja: number }>('SELECT COUNT(*) n, COUNT(*) FILTER (WHERE source = ?) deja FROM usage_visites WHERE jour = ?', source, jour))!;
    if (jourSource.n >= MAX_SOURCES_PAR_JOUR && !jourSource.deja) source = 'autre';
    await run('INSERT INTO usage_visites (jour, source, n) VALUES (?,?,1) ON CONFLICT (jour, source) DO UPDATE SET n = usage_visites.n + 1', jour, source);
  }

  // ---------- Actions clés et activité ----------
  // Ne doit jamais faire échouer l'action elle-même.
  async function action(method: string, route: string, resultat: unknown, user: UserRow | null): Promise<void> {
    const nom = ACTIONS[`${method} ${route}`];
    if (!nom || autorise(user)) return;
    const ids = (resultat as { ids?: unknown[] } | undefined)?.ids;
    await run('INSERT INTO usage_actions (jour, action, n) VALUES (?,?,?) ON CONFLICT (jour, action) DO UPDATE SET n = usage_actions.n + excluded.n', jourDe(), nom, Array.isArray(ids) ? ids.length : 1)
      .catch((e) => signaler(e, 'supervision : action'));
  }
  // Date de dernière activité du compte ; à sa première activité de la semaine, +1 au retour de sa semaine d'inscription.
  async function activite(user: UserRow): Promise<void> {
    const avant = user.derniere_activite;
    if (avant && now() - avant < ACTIVITE_MS) return;
    try {
      const r = await run('UPDATE users SET derniere_activite = ? WHERE id = ? AND (derniere_activite IS NULL OR derniere_activite <= ?)', now(), user.id, now() - ACTIVITE_MS);
      const semaine = lundi(jourDe());
      if (!r.changes || autorise(user) || (avant && lundi(jourDe(avant)) === semaine)) return;
      await run('INSERT INTO usage_retour (cohorte, semaine, n) VALUES (?,?,1) ON CONFLICT (cohorte, semaine) DO UPDATE SET n = usage_retour.n + 1', lundi(todayIso(new Date(user.created_at))), semaine);
    } catch (e) { await signaler(e, 'supervision : activité'); }
  }

  // ---------- Écran Supervision ----------
  async function bilan(jours: number) {
    const fin = jourDe(), debut = addDays(fin, 1 - jours);
    const semaine = lundi(fin), premiereCohorte = addDays(semaine, -7 * 7);
    const [ecrans, vues, visites, sources, appareils, actions, entonnoir, inscrits, retour, debutRetour, erreurs, totaux, parcours, arrets, debutParcours] = await Promise.all([
      all('SELECT ecran, SUM(vues) vues, SUM(secondes) secondes FROM usage_ecrans WHERE jour >= ? GROUP BY ecran HAVING SUM(vues) > 0 ORDER BY 2 DESC', debut),
      all<{ jour: string; n: number }>('SELECT jour, SUM(vues) n FROM usage_ecrans WHERE jour >= ? GROUP BY jour', debut),
      one<{ n: number }>('SELECT COALESCE(SUM(n), 0) n FROM usage_visites WHERE jour >= ?', debut),
      all('SELECT source nom, SUM(n) n FROM usage_visites WHERE jour >= ? GROUP BY source ORDER BY 2 DESC LIMIT 10', debut),
      all('SELECT appareil nom, SUM(vues) n FROM usage_ecrans WHERE jour >= ? GROUP BY appareil HAVING SUM(vues) > 0 ORDER BY 2 DESC', debut),
      all('SELECT action nom, SUM(n) n FROM usage_actions WHERE jour >= ? GROUP BY action ORDER BY 2 DESC', debut),
      // Chaque étape suppose les précédentes. « offre » : au moins une organisation du compte a une offre payante en cours.
      one<Record<string, number>>(`WITH c AS (
          SELECT u.email_verified = 1 AS confirme,
            EXISTS (SELECT 1 FROM members m WHERE m.user_id = u.id) AS org,
            EXISTS (SELECT 1 FROM members m JOIN projects p ON p.org_id = m.org_id WHERE m.user_id = u.id) AS projet,
            EXISTS (SELECT 1 FROM members m JOIN tickets t ON t.org_id = m.org_id WHERE m.user_id = u.id) AS ticket,
            EXISTS (SELECT 1 FROM members m JOIN orgs o ON o.id = m.org_id WHERE m.user_id = u.id AND o.plan <> 'demarrage' AND o.sub_status = 'active') AS offre
          FROM users u WHERE (u.created_at AT TIME ZONE 'Europe/Paris')::date >= ? AND ${HORS_EQUIPE})
        SELECT COUNT(*) comptes, COUNT(*) FILTER (WHERE confirme) confirmes, COUNT(*) FILTER (WHERE confirme AND org) orgs,
          COUNT(*) FILTER (WHERE confirme AND org AND projet) projets, COUNT(*) FILTER (WHERE confirme AND org AND projet AND ticket) tickets,
          COUNT(*) FILTER (WHERE confirme AND org AND projet AND ticket AND offre) offres FROM c`, debut, equipe),
      all<{ cohorte: string; n: number }>(`SELECT date_trunc('week', u.created_at AT TIME ZONE 'Europe/Paris')::date cohorte, COUNT(*) n FROM users u WHERE ${HORS_EQUIPE} GROUP BY 1 HAVING date_trunc('week', MIN(u.created_at AT TIME ZONE 'Europe/Paris'))::date >= ? ORDER BY 1 DESC`, equipe, premiereCohorte),
      all<{ cohorte: string; semaine: string; n: number }>('SELECT * FROM usage_retour WHERE cohorte >= ?', premiereCohorte),
      one<{ s: string | null }>('SELECT MIN(semaine) s FROM usage_retour'),
      all('SELECT id, source, type, message, pile, origine, n, premiere, derniere FROM erreurs WHERE resolue_le IS NULL ORDER BY derniere DESC LIMIT 100'),
      one(`SELECT (SELECT COUNT(*) FROM users u WHERE ${HORS_EQUIPE}) comptes, (SELECT COUNT(*) FROM users u WHERE ${HORS_EQUIPE} AND u.derniere_activite >= ?) actifs,
        (SELECT COUNT(*) FROM erreurs WHERE resolue_le IS NULL) erreurs`, equipe, equipe, now() - 7 * JOUR),
      // Une étape de plus que l'affichage : elle dit combien de visites continuent après la dernière colonne.
      all('SELECT etape, de, vers, SUM(n) n FROM usage_passages WHERE jour >= ? AND etape BETWEEN 1 AND ? GROUP BY etape, de, vers ORDER BY 4 DESC', debut, ETAPES + 1),
      // Arrêts sur un écran = fois où l'on y est entré, moins fois où l'on est passé à un autre.
      all<{ ecran: string; entrees: number; arrets: number }>(`SELECT ecran, SUM(entrees) entrees, GREATEST(0, SUM(entrees) - SUM(suites)) arrets FROM (
          SELECT vers ecran, n entrees, 0 suites FROM usage_passages WHERE jour >= ? UNION ALL SELECT de, 0, n FROM usage_passages WHERE jour >= ? AND de <> '') p
        GROUP BY ecran HAVING SUM(entrees) > 0`, debut, debut),
      one<{ j: string | null }>('SELECT MIN(jour) j FROM usage_passages'),
    ]);
    const arretDe = new Map(arrets.map((a) => [a.ecran, a]));
    const parJour = new Map(vues.map((v) => [v.jour, Number(v.n)]));
    const depuis = debutRetour?.s ?? semaine;
    const mesure = mesureEcrans && (await reglages()).mesure_ecrans;
    return {
      jours, mesure_ecrans: mesure, alertes: await destinataires(),
      totaux: { ...totaux, vues: vues.reduce((s, v) => s + Number(v.n), 0), secondes: ecrans.reduce((s, e) => s + Number(e.secondes), 0), visites: Number(visites?.n ?? 0) },
      par_jour: Array.from({ length: jours }, (_, i) => { const jour = addDays(debut, i); return { jour, n: parJour.get(jour) ?? 0 }; }),
      ecrans: ecrans.map((e) => ({ ...e, entrees: Number(arretDe.get(e.ecran)?.entrees ?? 0), arrets: Number(arretDe.get(e.ecran)?.arrets ?? 0) })),
      parcours: { etapes: ETAPES, depuis: debutParcours?.j ?? null, passages: parcours },
      sources, appareils, actions, erreurs,
      entonnoir: [['Compte créé', 'comptes'], ['E-mail confirmé', 'confirmes'], ['Dans une organisation', 'orgs'], ['Avec un projet', 'projets'], ['Avec un ticket', 'tickets'], ['Offre payante', 'offres']]
        .map(([nom, cle]) => ({ nom, n: Number(entonnoir?.[cle] ?? 0) })),
      // null : semaine à venir, ou antérieure au début de la mesure.
      retour: inscrits.map((c) => ({
        cohorte: c.cohorte, inscrits: Number(c.n),
        semaines: Array.from({ length: 8 }, (_, i) => {
          const s = addDays(c.cohorte, 7 * i);
          return s > semaine || s < depuis ? null : retour.find((r) => r.cohorte === c.cohorte && r.semaine === s)?.n ?? 0;
        }),
      })),
    };
  }
  // Réglée : disparaît de la liste ; si elle revient, elle est rouverte et une alerte repart.
  const regler = async (id: number): Promise<boolean> => (await run('UPDATE erreurs SET resolue_le = ?, alerte_le = NULL WHERE id = ?', now(), id)).changes > 0;
  async function purger(): Promise<void> {
    const limiteJour = addDays(jourDe(), -GARDE_USAGE_JOURS);
    for (const t of ['usage_ecrans', 'usage_visites', 'usage_passages', 'usage_actions']) await run(`DELETE FROM ${t} WHERE jour < ?`, limiteJour);
    await run('DELETE FROM usage_retour WHERE semaine < ?', limiteJour);
    await run('DELETE FROM erreurs WHERE derniere < ?', now() - GARDE_ERREURS_JOURS * JOUR);
  }
  return { proprietaires: emails, destinataires, signaler, autorise, action, activite, ecran, erreurNavigateur, bilan, regler, purger, alerter };
}
