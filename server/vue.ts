// Vue d'ensemble de la console propriétaire : l'activité de tout CapJ sur une page.
// Lue dans les tables existantes, donc depuis le premier compte. Des nombres, des dates et des noms d'organisations ou
// de comptes ; jamais le nom ni le contenu des projets et des tickets.
import type { Db } from './db.ts';
import * as D from './domain.ts';
import type { Cycle, PlanKey } from './types.ts';

const JOUR = 86400000;
const ACTIF_JOURS = 7;
const INACTIF_JOURS = 14;      // organisation sans visite : à relancer
const DEMARRAGE_JOURS = 3;     // délai laissé pour confirmer son adresse ou créer un premier projet
const PARIS = (col: string): string => `(${col} AT TIME ZONE 'Europe/Paris')::date`;

export async function vueEnsemble({ db, now, equipe }: { db: Db; now: number; equipe: string[] }, jours: number) {
  const { all, one } = db;
  const fin = D.todayIso(new Date(now)), debut = D.addDays(fin, 1 - jours), avant = D.addDays(debut, -jours);
  const iso = (n: number): string => new Date(now - n * JOUR).toISOString();
  const eq = equipe.join(',');
  const HORS_EQUIPE = "NOT (lower(u.email) = ANY(string_to_array(?, ',')))"; // comptes propriétaires exclus
  // Total de la période et de la précédente, de même durée, puis détail par jour.
  const parJour = (table: string, col: string, filtre = 'TRUE', ...p: string[]) =>
    all<{ jour: string; n: number }>(`SELECT ${PARIS(col)} jour, COUNT(*) n FROM ${table} WHERE ${PARIS(col)} >= ? AND ${filtre} GROUP BY 1`, avant, ...p);
  const DERNIERE_VISITE = '(SELECT MAX(m.last_access) FROM members m WHERE m.org_id = o.id)';
  const nommer = (sql: string, ...p: string[]) => all<{ nom: string }>(sql, ...p).then((l) => l.map((x) => x.nom));

  const [comptes, orgs, tickets, totaux, abonnees, actives, impayees, resiliees, sansProjet, inactives, nonConfirmes, erreurs, recents] = await Promise.all([
    parJour('users u', 'u.created_at', HORS_EQUIPE, eq),
    parJour('orgs o', 'o.created_at'),
    parJour('tickets t', 't.created_at'),
    one<Record<string, number>>(`SELECT (SELECT COUNT(*) FROM users u WHERE ${HORS_EQUIPE}) comptes, (SELECT COUNT(*) FROM users u WHERE ${HORS_EQUIPE} AND u.derniere_activite >= ?) comptes_actifs,
      (SELECT COUNT(*) FROM orgs) orgs, (SELECT COUNT(*) FROM orgs o WHERE ${DERNIERE_VISITE} >= ?) orgs_actives,
      (SELECT COUNT(*) FROM projects p WHERE p.deleted_at IS NULL AND p.archived = 0) projets`, eq, eq, now - ACTIF_JOURS * JOUR, iso(ACTIF_JOURS)),
    all<{ plan: PlanKey; cycle: Cycle }>("SELECT plan, billing_cycle cycle FROM orgs WHERE sub_status = 'active'"),
    all<{ nom: string; n: number }>(`SELECT o.name nom, COUNT(*) n FROM history h JOIN orgs o ON o.id = h.org_id WHERE ${PARIS('h.at')} >= ? GROUP BY o.id, o.name ORDER BY 2 DESC, 1 LIMIT 8`, debut),
    nommer("SELECT name nom FROM orgs WHERE stripe_status IN ('past_due','unpaid') ORDER BY name"),
    nommer("SELECT name nom FROM orgs WHERE sub_status = 'active' AND cancel_at_period_end = 1 ORDER BY name"),
    nommer('SELECT o.name nom FROM orgs o WHERE o.created_at < ? AND NOT EXISTS (SELECT 1 FROM projects p WHERE p.org_id = o.id AND p.deleted_at IS NULL) ORDER BY o.created_at DESC', iso(DEMARRAGE_JOURS)),
    nommer(`SELECT o.name nom FROM orgs o WHERE EXISTS (SELECT 1 FROM projects p WHERE p.org_id = o.id AND p.deleted_at IS NULL) AND COALESCE(${DERNIERE_VISITE}, o.created_at) < ? ORDER BY ${DERNIERE_VISITE} DESC NULLS LAST`, iso(INACTIF_JOURS)),
    nommer(`SELECT u.email nom FROM users u WHERE u.email_verified = 0 AND u.created_at < ? AND ${HORS_EQUIPE} ORDER BY u.created_at DESC`, iso(DEMARRAGE_JOURS), eq),
    one<{ n: number }>('SELECT COUNT(*) n FROM erreurs WHERE resolue_le IS NULL'),
    all<{ le: string; quoi: string; qui: string }>(`SELECT * FROM (
        SELECT u.created_at le, 'Compte créé' quoi, u.name || ' (' || u.email || ')' qui FROM users u WHERE ${HORS_EQUIPE}
        UNION ALL SELECT o.created_at, 'Organisation créée', o.name FROM orgs o
        UNION ALL SELECT p.created_at, 'Projet créé', o.name FROM projects p JOIN orgs o ON o.id = p.org_id WHERE p.deleted_at IS NULL
        UNION ALL SELECT c.closed_at, 'Cap clôturé', o.name FROM caps c JOIN orgs o ON o.id = c.org_id WHERE c.closed_at IS NOT NULL
        UNION ALL SELECT m.joined_at, 'Membre ajouté', u.name || ', ' || o.name FROM members m JOIN users u ON u.id = m.user_id JOIN orgs o ON o.id = m.org_id WHERE m.joined_at > o.created_at + interval '1 minute'
        UNION ALL SELECT i.created_at, 'Facture émise', o.name || ', ' || replace(i.amount_ht::text, '.', ',') || ' € HT' FROM invoices i JOIN orgs o ON o.id = i.org_id
      ) a ORDER BY le DESC LIMIT 8`, eq),
  ]);

  const serie = (lignes: { jour: string; n: number }[]) => {
    const m = new Map(lignes.map((l) => [l.jour, Number(l.n)]));
    const somme = (depuis: string) => Array.from({ length: jours }, (_, i) => m.get(D.addDays(depuis, i)) ?? 0).reduce((a, b) => a + b, 0);
    return { total: somme(debut), precedent: somme(avant), par_jour: Array.from({ length: jours }, (_, i) => { const jour = D.addDays(debut, i); return { jour, n: m.get(jour) ?? 0 }; }) };
  };
  const payantes = abonnees.filter((o) => D.isPaidPlan(o.plan));
  const suivi = (titre: string, onglet: string, noms: string[]) => ({ titre, onglet, n: noms.length, exemples: noms.slice(0, 3) });
  return {
    jours, totaux,
    comptes: serie(comptes), orgs: serie(orgs), tickets: serie(tickets),
    // Équivalent mensuel HT des abonnements en cours.
    revenu: { mensuel: Math.round(payantes.reduce((s, o) => s + (o.cycle === 'annuel' ? D.planPrice(o.plan, 'annuel') / 12 : D.planPrice(o.plan, 'mensuel')), 0)), offres: payantes.length },
    actives,
    a_suivre: [
      suivi('Paiement en échec', 'organisations', impayees),
      suivi('Résiliation demandée', 'organisations', resiliees),
      { titre: 'Erreurs à traiter', onglet: 'supervision', n: Number(erreurs?.n ?? 0), exemples: [] as string[] },
      suivi(`Organisations sans projet après ${DEMARRAGE_JOURS} jours`, 'organisations', sansProjet),
      suivi(`Organisations sans visite depuis ${INACTIF_JOURS} jours`, 'organisations', inactives),
      suivi(`E-mail non confirmé après ${DEMARRAGE_JOURS} jours`, 'comptes', nonConfirmes),
    ].filter((s) => s.n > 0),
    recents,
  };
}
