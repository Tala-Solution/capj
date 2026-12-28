// Console propriétaire (/console) : réglages de CapJ modifiables sans redéploiement, et état de la configuration.
// Accès : comptes de SUPERVISION_EMAILS. Cette liste reste dans le déploiement : personne ne peut s'ouvrir l'accès
// depuis l'application. Les clés et mots de passe ne sont jamais renvoyés, seulement leur présence.
import type { Db } from './db.ts';
import * as D from './domain.ts';
import { fail } from './http.ts';
import type { Cycle, PlanKey } from './types.ts';

export interface Reglages {
  alertes: string[];        // destinataires des alertes ; vide : les comptes propriétaires
  mesure_ecrans: boolean;   // en plus de MESURE_ECRANS (server/reglages.ts), qui commande aussi les pages légales
  max_upload_mo: number;    // taille maximale d'une pièce jointe
}
export interface ConsoleDeps {
  db: Db;
  now: () => number;
  defauts: Reglages;
  validEmail: (e: unknown) => e is string;
}
const MAX_DESTINATAIRES = 10;
export const MAX_UPLOAD_MO = 50; // un fichier est lu en mémoire, puis gardé en base

export function createReglages({ db, now, defauts, validEmail }: ConsoleDeps) {
  let connus = defauts; // dernières valeurs lues : une alerte doit partir même si la base ne répond plus
  async function lire(): Promise<Reglages> {
    const lignes = await db.all<{ cle: string; valeur: string }>('SELECT cle, valeur FROM reglages_console');
    connus = { ...defauts, ...Object.fromEntries(lignes.filter((l) => l.cle in defauts).map((l) => [l.cle, JSON.parse(l.valeur)])) };
    return connus;
  }
  const lireOuDernier = (): Promise<Reglages> => lire().catch(() => connus);

  async function modifier(corps: Record<string, unknown>, userId: number): Promise<Reglages> {
    const nouveau: Partial<Reglages> = {};
    if (corps.alertes !== undefined) {
      if (!Array.isArray(corps.alertes)) fail(400, 'Liste de destinataires invalide.');
      const liste = [...new Set(corps.alertes.map((e) => String(e).trim().toLowerCase()).filter(Boolean))];
      const faux = liste.find((e) => !validEmail(e));
      if (faux) fail(400, `Adresse e-mail invalide : ${faux}`);
      if (liste.length > MAX_DESTINATAIRES) fail(400, `${MAX_DESTINATAIRES} destinataires au maximum.`);
      nouveau.alertes = liste;
    }
    if (corps.mesure_ecrans !== undefined) {
      if (typeof corps.mesure_ecrans !== 'boolean') fail(400, 'Réglage de la mesure invalide.');
      nouveau.mesure_ecrans = corps.mesure_ecrans;
    }
    if (corps.max_upload_mo !== undefined) {
      const n = Number(corps.max_upload_mo);
      if (!Number.isInteger(n) || n < 1 || n > MAX_UPLOAD_MO) fail(400, `La taille maximale doit être un nombre entier entre 1 et ${MAX_UPLOAD_MO} Mo.`);
      nouveau.max_upload_mo = n;
    }
    await db.tx(async () => {
      for (const [cle, valeur] of Object.entries(nouveau)) {
        await db.run(`INSERT INTO reglages_console (cle, valeur, modifie_le, modifie_par) VALUES (?,?,?,?)
          ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur, modifie_le = excluded.modifie_le, modifie_par = excluded.modifie_par`, cle, JSON.stringify(valeur), now(), userId);
      }
    });
    return lire();
  }
  const derniereModification = () => db.one<{ le: number; par: string | null }>(
    'SELECT r.modifie_le le, u.name par FROM reglages_console r LEFT JOIN users u ON u.id = r.modifie_par ORDER BY r.modifie_le DESC LIMIT 1');
  return { lire, lireOuDernier, modifier, derniereModification };
}

// ---------- Organisations et comptes ----------
// Vue d'administration : des nombres et des dates, jamais le nom ni le contenu des projets et des tickets.
const MAX_LIGNES = 500;
export async function listeOrganisations(db: Db) {
  const [lignes, total] = await Promise.all([
    db.all<{ plan: PlanKey; billing_cycle: Cycle; sub_status: string }>(`SELECT o.id, o.name nom, o.plan, o.billing_cycle, o.sub_status, o.period_end echeance, o.cancel_at_period_end = 1 resilie, o.created_at creee_le,
        (SELECT COUNT(*) FROM members m WHERE m.org_id = o.id) membres,
        (SELECT COUNT(*) FROM projects p WHERE p.org_id = o.id AND p.deleted_at IS NULL) projets,
        (SELECT COUNT(*) FROM tickets t JOIN projects p ON p.id = t.project_id WHERE t.org_id = o.id AND t.deleted_at IS NULL AND p.deleted_at IS NULL) tickets,
        (SELECT string_agg(u.email, ', ' ORDER BY u.email) FROM members m JOIN users u ON u.id = m.user_id WHERE m.org_id = o.id AND m.role = 'admin') admins,
        (SELECT (EXTRACT(EPOCH FROM MAX(m.last_access)) * 1000)::bigint FROM members m WHERE m.org_id = o.id) derniere_activite
      FROM orgs o ORDER BY o.created_at DESC, o.id DESC LIMIT ${MAX_LIGNES}`),
    db.one<{ n: number }>('SELECT COUNT(*) n FROM orgs'),
  ]);
  return { total: Number(total?.n ?? 0), organisations: lignes.map(({ plan, ...o }) => ({ ...o, offre: D.PLANS[plan].label, payante: D.isPaidPlan(plan) })) };
}
export async function listeComptes(db: Db) {
  const [comptes, total] = await Promise.all([
    db.all(`SELECT u.id, u.name nom, u.email, u.created_at inscrit_le, u.email_verified = 1 confirme,
        COALESCE(u.derniere_activite, (SELECT (EXTRACT(EPOCH FROM MAX(m.last_access)) * 1000)::bigint FROM members m WHERE m.user_id = u.id)) derniere_activite,
        (SELECT string_agg(o.name, ', ' ORDER BY o.name) FROM members m JOIN orgs o ON o.id = m.org_id WHERE m.user_id = u.id) organisations
      FROM users u ORDER BY 6 DESC NULLS LAST, u.id DESC LIMIT ${MAX_LIGNES}`),
    db.one<{ n: number }>('SELECT COUNT(*) n FROM users'),
  ]);
  return { total: Number(total?.n ?? 0), comptes };
}

// ---------- État de la configuration (lecture seule) ----------
export interface Etat { nom: string; valeur: string; niveau: 'ok' | 'attention' | 'info' }
export function etatConfiguration(c: {
  baseUrl: string; paiement: 'demo' | 'beta' | 'stripe'; cleStripe: string; secretWebhook: string; expediteur: string | null; raisonSansMail: string | null;
}): Etat[] {
  const stripeActif = c.paiement === 'stripe';
  const absente = (mot: string): Pick<Etat, 'valeur' | 'niveau'> => ({ valeur: mot, niveau: stripeActif ? 'attention' : 'info' });
  const cle = /^[sr]k_live_/.test(c.cleStripe) ? 'Enregistrée (paiements réels)' : /^[sr]k_test_/.test(c.cleStripe) ? 'Enregistrée (mode test)' : 'Enregistrée';
  return [
    { nom: 'Adresse du site', valeur: c.baseUrl, niveau: 'info' },
    { nom: 'Paiement', valeur: { beta: 'Accès gratuit, sans paiement', stripe: 'Paiement en ligne par Stripe', demo: 'Paiement simulé (développement)' }[c.paiement], niveau: stripeActif ? 'ok' : 'info' },
    { nom: 'Clé Stripe', ...(c.cleStripe ? { valeur: cle, niveau: 'ok' as const } : absente('Absente')) },
    { nom: 'Secret du webhook Stripe', ...(c.secretWebhook ? { valeur: 'Enregistré', niveau: 'ok' as const } : absente('Absent')) },
    { nom: 'Envoi des e-mails', ...(c.expediteur ? { valeur: `Actif, depuis ${c.expediteur}`, niveau: 'ok' as const } : { valeur: c.raisonSansMail ?? 'Non configuré', niveau: 'attention' as const }) },
  ];
}
export const grilleOffres = () => (Object.keys(D.PLANS) as PlanKey[]).filter(D.isOfferedPlan).map((k) => {
  const p = D.PLANS[k];
  return { nom: p.label, mensuel: p.price, annuel: D.planPrice(k, 'annuel'), membres: p.members === Infinity ? null : p.members, projets: p.projects === Infinity ? null : p.projects };
});
