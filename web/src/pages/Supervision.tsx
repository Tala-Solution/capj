// Supervision de CapJ, réservée à l'équipe (SUPERVISION_EMAILS) : usage, entonnoir, retour des comptes, activité, erreurs.
// Données : server/supervision.ts.
import { useState, type ReactNode } from 'react';
import { api } from '../api';
import { ApiErrorPage, Layout } from '../Layout';
import { pagePublique } from '../seo';
import { Button, Loading, Pastille, useLoad, useToast } from '../ui';
import { fmtDate, fmtDateTime } from '../util';

interface Total { nom: string; n: number }
interface Erreur { id: number; source: string; type: string; message: string; pile: string; origine: string; n: number; premiere: number; derniere: number }
interface Compte { id: number; nom: string; email: string; inscrit_le: string; confirme: boolean; derniere_activite: number | null; organisations: string | null }
interface Bilan {
  jours: number; mesure_ecrans: boolean; alertes: string[];
  totaux: { comptes: number; actifs: number; erreurs: number; vues: number; visites: number };
  par_jour: { jour: string; n: number }[];
  ecrans: { ecran: string; vues: number; secondes: number }[];
  sources: Total[]; appareils: Total[]; actions: Total[]; entonnoir: Total[];
  retour: { cohorte: string; inscrits: number; semaines: (number | null)[] }[];
  comptes: Compte[]; erreurs: Erreur[];
}

const NOMS: Record<string, string> = {
  '/projets': 'Liste des projets', '/projets/:id/tableau': 'Projet : Tableau', '/projets/:id/pilotage': 'Projet : Pilotage', '/projets/:id/decisions': 'Projet : Décisions',
  '/projets/:id/regles': 'Projet : Règles du jeu', '/projets/:id/reglages': 'Projet : Réglages', '/equipe': 'Équipe', '/abonnement': 'Abonnement', '/profil': 'Mon profil',
  '/corbeille': 'Corbeille', '/connexion': 'Connexion', '/inscription': 'Inscription', '/bienvenue': 'Bienvenue', '/invitation': 'Invitation', '/autoriser': 'Connexion d\'un assistant',
  '/mot-de-passe-oublie': 'Mot de passe oublié', '/reinitialiser': 'Nouveau mot de passe', '/': 'Accueil public',
};
const nomEcran = (e: string): string => NOMS[e] ?? pagePublique(e)?.nom ?? e;
const nombre = (n: number): string => n.toLocaleString('fr-FR');
const pct = (n: number, total: number): string => (total ? `${Math.round((n / total) * 100)} %` : '—');
const jourCourt = (j: string): string => new Date(`${j}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const instant = (ms: number): string => fmtDateTime(new Date(ms).toISOString());
function duree(s: number): string {
  if (s < 60) return `${Math.round(s)} s`;
  return `${Math.floor(s / 60)} min${Math.round(s % 60) ? ` ${Math.round(s % 60)} s` : ''}`;
}

const Tuile = ({ nom, n, note }: { nom: string; n: number; note: string }) => (
  <div className="card s-tuile"><span className="small muted">{nom}</span><b>{nombre(n)}</b><span className="small muted">{note}</span></div>
);
const Bloc = ({ titre, aide, children }: { titre: string; aide?: string; children: ReactNode }) => (
  <section className="card s-bloc"><h2>{titre}</h2>{aide && <p className="small muted">{aide}</p>}{children}</section>
);
const Vide = ({ children }: { children: ReactNode }) => <p className="muted">{children}</p>;

// Écrans vus par jour : une seule série, la valeur du jour survolé (ou atteint au clavier) s'affiche au-dessus.
function Barres({ jours }: { jours: Bilan['par_jour'] }) {
  const [actif, setActif] = useState<number | null>(null);
  const max = Math.max(1, ...jours.map((j) => j.n));
  const vu = actif === null ? null : jours[actif];
  return (
    <div>
      <p className="small s-lecture" role="status">{vu ? <><b>{nombre(vu.n)}</b> le {jourCourt(vu.jour)}</> : <span className="muted">Maximum : {nombre(Math.max(...jours.map((j) => j.n)))} en un jour. Survolez une barre pour lire sa valeur.</span>}</p>
      <div className="s-barres" onMouseLeave={() => setActif(null)}>
        {jours.map((j, i) => (
          <button key={j.jour} type="button" aria-label={`${jourCourt(j.jour)} : ${nombre(j.n)}`} onMouseEnter={() => setActif(i)} onFocus={() => setActif(i)} onBlur={() => setActif(null)}>
            <span style={{ height: `${(j.n / max) * 100}%` }} />
          </button>
        ))}
      </div>
      <div className="row small muted s-axe"><span>{jourCourt(jours[0].jour)}</span><span>{jourCourt(jours[jours.length - 1].jour)}</span></div>
    </div>
  );
}

// Liste classée avec une barre de proportion.
function Classement({ lignes, max, droite }: { lignes: Total[]; max?: number; droite?: (l: Total, i: number) => string }) {
  const haut = max ?? Math.max(1, ...lignes.map((l) => l.n));
  return (
    <ul className="s-classement">
      {lignes.map((l, i) => (
        <li key={l.nom}>
          <span>{l.nom}</span><b>{nombre(l.n)}{droite && <span className="small muted">{i ? ' · ' : ''}{droite(l, i)}</span>}</b>
          <span className="s-piste" aria-hidden="true"><span style={{ width: `${haut ? (l.n / haut) * 100 : 0}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}

export function SupervisionPage() {
  const [jours, setJours] = useState(30);
  const { toast, showError } = useToast();
  const { data: b, error, reload } = useLoad(() => api<Bilan>('GET', `/api/supervision?jours=${jours}`), [jours]);
  if (error) return <ApiErrorPage error={error} />;
  if (!b) return <Layout active="supervision"><Loading /></Layout>;
  const regler = async (id: number) => {
    try { await api('POST', `/api/supervision/erreurs/${id}/regler`); toast('Erreur classée. Si elle revient, vous serez alerté.'); } catch (e) { showError(e); }
    reload();
  };
  const tester = async () => {
    try { toast(`E-mail de test envoyé à ${(await api<{ email: string }>('POST', '/api/supervision/alerte-test')).email}.`); } catch (e) { showError(e); }
  };
  return (
    <Layout active="supervision">
      <div className="stack supervision">
        <div className="row s-tete">
          <div><Pastille>Équipe CapJ</Pastille><h1>Supervision</h1></div>
          <span className="spacer" />
          <label className="row small">Période
            <select value={jours} onChange={(e) => setJours(Number(e.target.value))} style={{ width: 'auto' }}>
              <option value={7}>7 jours</option><option value={30}>30 jours</option><option value={90}>90 jours</option>
            </select>
          </label>
        </div>

        <div className="s-tuiles">
          <Tuile nom="Comptes actifs" n={b.totaux.actifs} note={`sur 7 jours, parmi ${nombre(b.totaux.comptes)}`} />
          {b.mesure_ecrans && <Tuile nom="Visites" n={b.totaux.visites} note={`arrivées sur le site en ${b.jours} jours`} />}
          {b.mesure_ecrans && <Tuile nom="Écrans vus" n={b.totaux.vues} note={`en ${b.jours} jours`} />}
          <Tuile nom="Erreurs à traiter" n={b.totaux.erreurs} note="différentes" />
        </div>

        <Bloc titre="Erreurs" aide={`Alertes par e-mail à ${b.alertes.join(', ')} : à la première apparition, puis une fois par jour tant que l'erreur continue.`}>
          {b.erreurs.length === 0 ? <Vide>Aucune erreur à traiter.</Vide> : (
            <ul className="s-erreurs">
              {b.erreurs.map((e) => (
                <li key={e.id}>
                  <details>
                    <summary><b>{e.type}</b> {e.message}<span className="small muted">{e.source === 'serveur' ? 'Serveur' : 'Navigateur'} · {e.origine} · {nombre(e.n)} fois · dernière le {instant(e.derniere)}</span></summary>
                    <p className="small muted">Première apparition le {instant(e.premiere)}</p>
                    {e.pile && <pre>{e.pile}</pre>}
                  </details>
                  <Button small onClick={() => regler(e.id)}>Réglée</Button>
                </li>
              ))}
            </ul>
          )}
          <div><Button small onClick={tester}>Envoyer une alerte de test</Button></div>
        </Bloc>

        {b.mesure_ecrans ? (
          <Bloc titre="Écrans vus par jour" aide="Totaux anonymes, sans les comptes de l'équipe CapJ."><Barres jours={b.par_jour} /></Bloc>
        ) : <p className="notice">La mesure des écrans consultés n'est pas activée : les visites, les écrans vus et le temps passé ne sont pas comptés.</p>}

        <div className="s-deux">
          <Bloc titre="De l'inscription à l'offre payante" aide={`Comptes créés en ${b.jours} jours et étape atteinte à ce jour.`}>
            <Classement lignes={b.entonnoir} max={b.entonnoir[0].n} droite={(l, i) => (i ? pct(l.n, b.entonnoir[0].n) : '')} />
          </Bloc>
          <Bloc titre="Actions clés" aide="Depuis l'interface, Claude ou ChatGPT.">
            {b.actions.length ? <Classement lignes={b.actions} /> : <Vide>Aucune action sur la période.</Vide>}
          </Bloc>
          {b.mesure_ecrans && (
            <Bloc titre="Écrans les plus consultés" aide="Le temps est une moyenne par écran ouvert, estimée quand il est visible.">
              {b.ecrans.length ? (
                <div style={{ overflowX: 'auto' }}><table className="list">
                  <thead><tr><th>Écran</th><th className="s-nombre">Vues</th><th className="s-nombre">Temps moyen</th></tr></thead>
                  <tbody>{b.ecrans.map((e) => <tr key={e.ecran}><td>{nomEcran(e.ecran)}</td><td className="s-nombre">{nombre(e.vues)}</td><td className="s-nombre">{duree(e.secondes / e.vues)}</td></tr>)}</tbody>
                </table></div>
              ) : <Vide>Aucun écran vu sur la période.</Vide>}
            </Bloc>
          )}
          {b.mesure_ecrans && (
            <Bloc titre="Provenance des visites">
              {b.sources.length ? <Classement lignes={b.sources.map((s) => ({ ...s, nom: s.nom === 'direct' ? 'Accès direct' : s.nom }))} /> : <Vide>Aucune visite sur la période.</Vide>}
              {b.appareils.length > 0 && <p className="small muted">Écrans vus par appareil : {b.appareils.map((a) => `${a.nom} ${pct(a.n, b.totaux.vues)}`).join(', ')}.</p>}
            </Bloc>
          )}
        </div>

        <Bloc titre="Retour des utilisateurs" aide="Part des inscrits d'une semaine qui sont revenus dans CapJ, semaine après semaine. « — » : semaine à venir ou antérieure au début du suivi.">
          {b.retour.length ? (
            <div style={{ overflowX: 'auto' }}><table className="list s-retour">
              <thead><tr><th>Inscrits la semaine du</th><th className="s-nombre">Comptes</th>{Array.from({ length: 8 }, (_, i) => <th key={i} className="s-nombre">S+{i}</th>)}</tr></thead>
              <tbody>{b.retour.map((r) => (
                <tr key={r.cohorte}>
                  <td>{fmtDate(r.cohorte)}</td><td className="s-nombre">{nombre(r.inscrits)}</td>
                  {r.semaines.map((n, i) => (
                    <td key={i} className="s-nombre" title={n === null ? undefined : `${n} sur ${r.inscrits}`}
                      style={n === null ? undefined : { background: `color-mix(in srgb, var(--accent) ${Math.round((Math.min(n, r.inscrits) / r.inscrits) * 40)}%, transparent)` }}>{n === null ? '—' : pct(Math.min(n, r.inscrits), r.inscrits)}</td>
                  ))}
                </tr>
              ))}</tbody>
            </table></div>
          ) : <Vide>Aucune inscription ces 8 dernières semaines.</Vide>}
        </Bloc>

        <Bloc titre="Dernière activité des comptes" aide="Les 200 comptes les plus récemment actifs. Le détail de leur navigation n'est pas enregistré.">
          <div style={{ overflowX: 'auto' }}><table className="list">
            <thead><tr><th>Compte</th><th>Organisation</th><th>Inscription</th><th>Dernière activité</th></tr></thead>
            <tbody>{b.comptes.map((c) => (
              <tr key={c.id}>
                <td><div>{c.nom}</div><div className="small muted">{c.email}{c.confirme ? '' : ' (non confirmé)'}</div></td>
                <td>{c.organisations ?? '—'}</td><td className="small">{fmtDate(c.inscrit_le)}</td>
                <td className="small">{c.derniere_activite ? instant(c.derniere_activite) : '—'}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </Bloc>
      </div>
    </Layout>
  );
}
