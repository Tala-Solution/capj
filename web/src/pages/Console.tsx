// Console propriétaire (/console), réservée aux comptes propriétaires de CapJ : administration générale du SaaS.
// Ces comptes ne voient que la console (App.tsx) : ni projets, ni menus de l'application cliente.
// Données : server/supervision.ts et server/console.ts.
import { useState, type ReactNode } from 'react';
import { api } from '../api';
import { Layout } from '../Layout';
import { Button, checked, Field, Form, Loading, Pastille, useLoad, useToast, val } from '../ui';
import { fmtDate, fmtDateTime } from '../util';
import { Bloc, instant, nombre, SupervisionTab, Vide } from './Supervision';
import { VueEnsembleTab } from './VueEnsemble';

interface Vue {
  reglages: { alertes: string[]; mesure_ecrans: boolean; max_upload_mo: number };
  modification: { le: number; par: string | null } | null;
  proprietaires: string[]; mesure_possible: boolean; max_upload_limite: number;
  offres: { nom: string; mensuel: number; annuel: number; membres: number | null; projets: number | null }[];
  etat: { nom: string; valeur: string; niveau: 'ok' | 'attention' | 'info' }[];
}
export const ONGLETS = [['vue', 'Vue d\'ensemble'], ['organisations', 'Organisations'], ['comptes', 'Comptes'], ['supervision', 'Supervision'], ['reglages', 'Réglages']] as const;
export type OngletConsole = (typeof ONGLETS)[number][0];
const CONTENUS = { vue: VueEnsembleTab, supervision: SupervisionTab, organisations: OrganisationsTab, comptes: ComptesTab, reglages: ReglagesTab };

export function ConsolePage({ onglet }: { onglet: OngletConsole }) {
  const Contenu = CONTENUS[onglet];
  return (
    <Layout active={onglet}>
      <Pastille>Administration de CapJ</Pastille>
      <h1>{ONGLETS.find(([k]) => k === onglet)![1]}</h1>
      <Contenu />
    </Layout>
  );
}

// ---------- Listes ----------
const contient = (q: string, ...textes: (string | null)[]): boolean => textes.some((t) => t?.toLowerCase().includes(q.trim().toLowerCase()));
function Liste({ total, affiches, charges, q, setQ, quoi, children }: { total: number; affiches: number; charges: number; q: string; setQ: (q: string) => void; quoi: string; children: ReactNode }) {
  return (
    <section className="card s-bloc supervision">
      <div className="row">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un nom ou un e-mail" aria-label="Rechercher" style={{ flex: '1 1 240px', maxWidth: 360 }} />
        <span className="small muted" role="status">{q.trim() ? `${nombre(affiches)} sur ${nombre(total)}` : nombre(total)} {quoi}{total > charges && `, dont ${nombre(charges)} affichés ici`}</span>
      </div>
      {affiches ? <div style={{ overflowX: 'auto' }}>{children}</div> : <Vide>Aucun résultat.</Vide>}
    </section>
  );
}

interface Organisation {
  id: number; nom: string; offre: string; payante: boolean; billing_cycle: string; sub_status: string; echeance: number | null; resilie: boolean; creee_le: string;
  membres: number; projets: number; tickets: number; admins: string | null; derniere_activite: number | null;
}
function abonnement(o: Organisation): string {
  if (o.sub_status === 'ended') return 'Terminé';
  if (!o.payante || !o.echeance) return '';
  return `${o.billing_cycle}, ${o.resilie ? 'fin' : 'renouvellement'} le ${fmtDate(new Date(o.echeance).toISOString())}`;
}
function OrganisationsTab() {
  const [q, setQ] = useState('');
  const { data: d, error } = useLoad(() => api<{ total: number; organisations: Organisation[] }>('GET', '/api/console/organisations'), []);
  if (error) return <div className="error">{error.message}</div>;
  if (!d) return <Loading />;
  const vues = d.organisations.filter((o) => contient(q, o.nom, o.admins));
  return (
    <Liste total={d.total} affiches={vues.length} charges={d.organisations.length} q={q} setQ={setQ} quoi="organisations">
      <table className="list">
        <thead><tr><th>Organisation</th><th>Offre</th><th className="s-nombre">Membres</th><th className="s-nombre">Projets</th><th className="s-nombre">Tickets</th><th>Création</th><th>Dernière activité</th></tr></thead>
        <tbody>{vues.map((o) => (
          <tr key={o.id}>
            <td><div>{o.nom}</div><div className="small muted">{o.admins ?? 'Aucun admin'}</div></td>
            <td><span className={`pill${o.payante ? ' accent' : ''}`}>{o.offre}</span><div className="small muted">{abonnement(o)}</div></td>
            <td className="s-nombre">{nombre(o.membres)}</td><td className="s-nombre">{nombre(o.projets)}</td><td className="s-nombre">{nombre(o.tickets)}</td>
            <td className="small">{fmtDate(o.creee_le)}</td><td className="small">{o.derniere_activite ? instant(o.derniere_activite) : '—'}</td>
          </tr>
        ))}</tbody>
      </table>
    </Liste>
  );
}

interface Compte { id: number; nom: string; email: string; inscrit_le: string; confirme: boolean; derniere_activite: number | null; organisations: string | null }
function ComptesTab() {
  const [q, setQ] = useState('');
  const { data: d, error } = useLoad(() => api<{ total: number; comptes: Compte[] }>('GET', '/api/console/comptes'), []);
  if (error) return <div className="error">{error.message}</div>;
  if (!d) return <Loading />;
  const vus = d.comptes.filter((c) => contient(q, c.nom, c.email, c.organisations));
  return (
    <Liste total={d.total} affiches={vus.length} charges={d.comptes.length} q={q} setQ={setQ} quoi="comptes">
      <table className="list">
        <thead><tr><th>Compte</th><th>Organisation</th><th>Inscription</th><th>Dernière activité</th></tr></thead>
        <tbody>{vus.map((c) => (
          <tr key={c.id}>
            <td><div>{c.nom} {!c.confirme && <span className="pill warn">E-mail non confirmé</span>}</div><div className="small muted">{c.email}</div></td>
            <td>{c.organisations ?? '—'}</td><td className="small">{fmtDate(c.inscrit_le)}</td>
            <td className="small">{c.derniere_activite ? instant(c.derniere_activite) : '—'}</td>
          </tr>
        ))}</tbody>
      </table>
    </Liste>
  );
}

// ---------- Réglages ----------
const PASTILLES = { ok: ['accent', 'En place'], attention: ['warn', 'À vérifier'] } as const;
const limite = (n: number | null): string => (n === null ? 'Illimité' : String(n));

function ReglagesTab() {
  const { toast } = useToast();
  const { data: v, error, reload } = useLoad(() => api<Vue>('GET', '/api/console/reglages'), []);
  if (error) return <div className="error">{error.message}</div>;
  if (!v) return <Loading />;
  const enregistrer = async (corps: Partial<Vue['reglages']>) => {
    await api('PATCH', '/api/console/reglages', corps);
    toast('Réglages enregistrés. Ils s\'appliquent tout de suite.');
    reload();
  };
  return (
    <div className="stack supervision">
      <div className="s-deux">
        <Bloc titre="Alertes" aide="E-mails envoyés quand une erreur apparaît ou continue.">
          <Form onSubmit={(f) => enregistrer({ alertes: val(f, 'alertes').split(/[,;\s]+/).filter(Boolean) })}>
            <Field label="Destinataires" hint={`Une adresse par ligne. Vide : ${v.proprietaires.join(', ')}.`}>
              <textarea name="alertes" rows={3} defaultValue={v.reglages.alertes.join('\n')} placeholder={v.proprietaires.join('\n')} spellCheck={false} />
            </Field>
            <Button type="submit" primary>Enregistrer</Button>
          </Form>
        </Bloc>
        <Bloc titre="Usage et fichiers">
          <Form onSubmit={(f) => enregistrer({ max_upload_mo: Number(val(f, 'max_upload_mo')), ...(v.mesure_possible ? { mesure_ecrans: checked(f, 'mesure_ecrans') } : {}) })}>
            <Field label="Taille maximale d'une pièce jointe, en Mo" hint={`De 1 à ${v.max_upload_limite} Mo, pour toutes les organisations.`}>
              <input name="max_upload_mo" type="number" min={1} max={v.max_upload_limite} defaultValue={v.reglages.max_upload_mo} />
            </Field>
            <div className="field">
              <label className="row"><input name="mesure_ecrans" type="checkbox" defaultChecked={v.mesure_possible && v.reglages.mesure_ecrans} disabled={!v.mesure_possible} /> Compter les écrans consultés</label>
              <div className="small muted">Totaux anonymes. Les chiffres déjà enregistrés sont gardés si vous coupez la mesure.</div>
            </div>
            <Button type="submit" primary>Enregistrer</Button>
          </Form>
        </Bloc>
      </div>
      {v.modification && <p className="small muted">Dernière modification le {fmtDateTime(new Date(v.modification.le).toISOString())}{v.modification.par && ` par ${v.modification.par}`}.</p>}

      <Bloc titre="Paiement, e-mails et clés" aide="Lecture seule. Les clés et mots de passe ne sont jamais affichés.">
        <div style={{ overflowX: 'auto' }}><table className="list">
          <thead><tr><th>Réglage</th><th>Valeur</th><th>État</th></tr></thead>
          <tbody>{v.etat.map((e) => <tr key={e.nom}><td>{e.nom}</td><td>{e.valeur}</td><td>{e.niveau !== 'info' && <span className={`pill ${PASTILLES[e.niveau][0]}`}>{PASTILLES[e.niveau][1]}</span>}</td></tr>)}</tbody>
        </table></div>
        <p className="small muted">Pour les changer : <a href="https://github.com/Tala-Solution/capj/settings/environments" target="_blank" rel="noreferrer">environnement « prod » sur GitHub</a>, puis relancer le déploiement.</p>
      </Bloc>

      <div className="s-deux">
        <Bloc titre="Offres" aide="Lecture seule : ces prix figurent aussi sur le site public et dans Stripe. Prix HT, par organisation.">
          <div style={{ overflowX: 'auto' }}><table className="list">
            <thead><tr><th>Offre</th><th className="s-nombre">Par mois</th><th className="s-nombre">Par an</th><th className="s-nombre">Membres</th><th className="s-nombre">Projets</th></tr></thead>
            <tbody>{v.offres.map((o) => <tr key={o.nom}><td>{o.nom}</td><td className="s-nombre">{o.mensuel} €</td><td className="s-nombre">{o.annuel} €</td><td className="s-nombre">{limite(o.membres)}</td><td className="s-nombre">{limite(o.projets)}</td></tr>)}</tbody>
          </table></div>
        </Bloc>
        <Bloc titre="Accès à la console" aide="Comptes propriétaires, avec une adresse confirmée. Les admins des organisations clientes n'y ont pas accès.">
          <ul style={{ paddingLeft: 20 }}>{v.proprietaires.map((e) => <li key={e}>{e}</li>)}</ul>
          <p className="small muted">Pour ajouter ou retirer un compte : variable SUPERVISION_EMAILS du même environnement GitHub.</p>
        </Bloc>
      </div>
    </div>
  );
}
