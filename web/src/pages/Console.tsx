// Console propriétaire (/console), réservée aux comptes propriétaires de CapJ : supervision et réglages.
// Données : server/supervision.ts et server/console.ts.
import { api } from '../api';
import { Layout } from '../Layout';
import { Link } from '../router';
import { Button, checked, Field, Form, Loading, Pastille, useLoad, useToast, val } from '../ui';
import { fmtDateTime } from '../util';
import { Bloc, SupervisionTab } from './Supervision';

interface Vue {
  reglages: { alertes: string[]; mesure_ecrans: boolean; max_upload_mo: number };
  modification: { le: number; par: string | null } | null;
  proprietaires: string[]; mesure_possible: boolean; max_upload_limite: number;
  offres: { nom: string; mensuel: number; annuel: number; membres: number | null; projets: number | null }[];
  etat: { nom: string; valeur: string; niveau: 'ok' | 'attention' | 'info' }[];
}
const ONGLETS = [['supervision', 'Supervision'], ['reglages', 'Réglages']] as const;
export type OngletConsole = (typeof ONGLETS)[number][0];

export function ConsolePage({ onglet }: { onglet: OngletConsole }) {
  return (
    <Layout active="console">
      <Pastille>Propriétaire de CapJ</Pastille>
      <h1>Console</h1>
      <nav className="tabs" aria-label="Console">
        {ONGLETS.map(([k, nom]) => <Link key={k} href={`/console/${k}`} className={onglet === k ? 'active' : ''} aria-current={onglet === k ? 'page' : undefined}>{nom}</Link>)}
      </nav>
      {onglet === 'supervision' ? <SupervisionTab /> : <ReglagesTab />}
    </Layout>
  );
}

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
