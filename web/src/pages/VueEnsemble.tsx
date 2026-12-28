// Onglet « Vue d'ensemble » de la console propriétaire (Console.tsx) : l'activité de tout CapJ. Données : server/vue.ts.
import { useEffect, useState } from 'react';
import { api } from '../api';
import { Link } from '../router';
import { Loading, useLoad } from '../ui';
import { fmtDateTime } from '../util';
import { Barres, Bloc, Classement, nombre, Vide } from './Supervision';

interface Serie { total: number; precedent: number; par_jour: { jour: string; n: number }[] }
interface Vue {
  jours: number;
  totaux: { comptes: number; comptes_actifs: number; orgs: number; orgs_actives: number; projets: number };
  comptes: Serie; orgs: Serie; tickets: Serie;
  revenu: { mensuel: number; offres: number };
  actives: { nom: string; n: number }[];
  a_suivre: { titre: string; onglet: string; n: number; exemples: string[] }[];
  recents: { le: string; quoi: string; qui: string }[];
}
const ACTUALISATION_MS = 60_000;

const Chiffre = ({ nom, valeur, note }: { nom: string; valeur: string; note: string }) => (
  <div className="card s-tuile"><span className="small muted">{nom}</span><b>{valeur}</b><span className="small muted">{note}</span></div>
);
function evolution(s: Serie, jours: number): string {
  const d = s.total - s.precedent;
  return `${d === 0 ? 'autant que' : `${d > 0 ? '+' : '−'}${nombre(Math.abs(d))} par rapport aux`} ${d === 0 ? 'les ' : ''}${jours} jours précédents`;
}

export function VueEnsembleTab() {
  const [jours, setJours] = useState(30);
  const { data: v, error, reload } = useLoad(() => api<Vue>('GET', `/api/console/vue?jours=${jours}`), [jours]);
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') reload(); }, ACTUALISATION_MS);
    return () => clearInterval(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <div className="error">{error.message}</div>;
  if (!v) return <Loading />;
  return (
    <div className="stack supervision">
      <div className="row s-tete">
        <span className="small muted">Actualisée chaque minute, sans les comptes propriétaires.</span>
        <span className="spacer" />
        <label className="row small">Période
          <select value={jours} onChange={(e) => setJours(Number(e.target.value))} style={{ width: 'auto' }}>
            <option value={7}>7 jours</option><option value={30}>30 jours</option><option value={90}>90 jours</option>
          </select>
        </label>
      </div>

      <div className="s-tuiles s-trois">
        <Chiffre nom="Nouveaux comptes" valeur={nombre(v.comptes.total)} note={evolution(v.comptes, v.jours)} />
        <Chiffre nom="Nouvelles organisations" valeur={nombre(v.orgs.total)} note={evolution(v.orgs, v.jours)} />
        <Chiffre nom="Tickets créés" valeur={nombre(v.tickets.total)} note={evolution(v.tickets, v.jours)} />
        <Chiffre nom="Comptes actifs" valeur={nombre(v.totaux.comptes_actifs)} note={`sur 7 jours, parmi ${nombre(v.totaux.comptes)}`} />
        <Chiffre nom="Organisations actives" valeur={nombre(v.totaux.orgs_actives)} note={`sur 7 jours, parmi ${nombre(v.totaux.orgs)}`} />
        <Chiffre nom="Revenu mensuel HT" valeur={`${nombre(v.revenu.mensuel)} €`} note={v.revenu.offres ? `${nombre(v.revenu.offres)} abonnement${v.revenu.offres > 1 ? 's' : ''} en cours` : 'aucun abonnement en cours'} />
      </div>

      <Bloc titre="À suivre">
        {v.a_suivre.length ? (
          <ul className="s-suivi">
            {v.a_suivre.map((s) => (
              <li key={s.titre}>
                <b>{nombre(s.n)}</b>
                <span><Link href={`/console/${s.onglet}`}>{s.titre}</Link>{s.exemples.length > 0 && <span className="small muted">{s.exemples.join(', ')}{s.n > s.exemples.length && ` et ${nombre(s.n - s.exemples.length)} de plus`}</span>}</span>
              </li>
            ))}
          </ul>
        ) : <Vide>Rien à signaler.</Vide>}
      </Bloc>

      <div className="s-deux">
        <Bloc titre="Comptes créés par jour"><Barres jours={v.comptes.par_jour} /></Bloc>
        <Bloc titre="Tickets créés par jour"><Barres jours={v.tickets.par_jour} /></Bloc>
        <Bloc titre="Organisations les plus actives" aide={`Changements faits sur les tickets en ${v.jours} jours.`}>
          {v.actives.length ? <Classement lignes={v.actives} /> : <Vide>Aucune activité sur la période.</Vide>}
        </Bloc>
        <Bloc titre="Activité récente">
          {v.recents.length ? (
            <ul className="s-suivi s-recents">{v.recents.map((r, i) => (
              <li key={i}><span>{r.quoi}<span className="small muted">{r.qui}</span></span><span className="small muted">{fmtDateTime(r.le)}</span></li>
            ))}</ul>
          ) : <Vide>Aucune activité.</Vide>}
        </Bloc>
      </div>
    </div>
  );
}
