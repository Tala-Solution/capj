// Page vitrine (adresse « / » pour les visiteurs non connectés) : maquette « V4 · fond de la V2, contenu de la V1 ».
// Contenu tiré du cahier des charges : la date d'abord, des garde-fous intégrés, le journal des décisions,
// la prise en main en 10 minutes, et ce que CapJ ne fera pas (pour rester simple face aux gros outils).
import { useEffect } from 'react';
import { Link } from '../router';

const FONCTIONS = [
  ['La date d\'abord', 'Compte à rebours, jours ouvrés restants et courbe d\'avancement visibles en permanence. Si le rythme décroche, CapJ vous propose de sortir un ticket du périmètre.'],
  ['Des garde-fous intégrés', 'Limite de tickets en cours par personne, colonnes « Plus tard » et « Parking » : les bonnes pratiques agiles sont dans l\'outil, pas dans un manuel.'],
  ['Le journal des décisions', 'Ce qui est tranché est noté, avec la raison et qui a décidé. On ne rediscute pas la même question à chaque réunion.'],
  ['Prêt en 10 minutes', 'Un modèle de projet, vos tickets collés d\'un coup, votre équipe invitée. En français, sans formation ni administrateur dédié.'],
];
const ETAPES = [
  ['Créez le projet et sa date', 'Un nom, une date cible, un modèle (logiciel, lancement, événement, marketing…). Le compte à rebours démarre.'],
  ['Collez vos tickets', 'Une liste, un ticket par ligne. Glissez-les ensuite de colonne en colonne, à la souris ou au clavier.'],
  ['Invitez l\'équipe', 'Associés, salariés ou freelances reçoivent un lien. Chacun voit les changements des autres en direct.'],
];
const SANS = ['Pas de diagramme de Gantt', 'Pas de saisie du temps passé', 'Pas de workflow à configurer', 'Pas de champs personnalisés à l\'infini', 'Pas de langage de requête', 'Pas de prix par utilisateur'];
// Prix : hypothèses du cahier des charges (section 10), à confirmer avant l'ouverture des ventes.
const OFFRES = [
  { nom: 'Démarrage', prix: '19 €', membres: 'Jusqu\'à 5 membres', projets: '3 projets actifs' },
  { nom: 'Équipe', prix: '49 €', membres: 'Jusqu\'à 15 membres', projets: 'Projets illimités', vedette: true },
  { nom: 'Structure', prix: '89 €', membres: 'Jusqu\'à 30 membres', projets: 'Projets illimités' },
];
const FAQ = [
  ['Pour quels projets ?', 'Tout projet qui a une date : un logiciel ou un site, le lancement d\'un produit, un événement, une campagne, un déménagement. Chaque projet a ses propres colonnes, domaines et types de tickets.'],
  ['Pouvons-nous récupérer nos données ?', 'Oui. Un admin peut exporter à tout moment toutes les données de son organisation.'],
  ['Que se passe-t-il à la fin de l\'essai ?', 'Sans abonnement, votre espace passe en lecture seule et vos données sont conservées 90 jours.'],
  ['Des freelances peuvent-ils participer ?', 'Oui : invitez-les par e-mail comme collaborateurs. Ils comptent dans le nombre de membres de votre offre.'],
];

const Essai = ({ className = 'v-btn v-btn-blanc' }: { className?: string }) => (
  <Link href="/inscription" className={className}>Essayer 30 jours gratuitement</Link>
);

export function Landing() {
  useEffect(() => { document.title = 'CapJ – Une date, un tableau, des décisions notées'; }, []);

  return (
    <div className="vitrine">
      <a className="skip" href="#contenu">Aller au contenu</a>
      <div className="v-nuit">
        <header className="v-entete v-large">
          <Link href="/" className="v-marque"><img src="/logo.svg" alt="" />CapJ</Link>
          <nav aria-label="Navigation principale" className="v-nav">
            <a href="#fonctions">Fonctionnalités</a><a href="#tarifs">Tarifs</a><a href="#questions">Questions</a>
          </nav>
          <span className="spacer" />
          <Link href="/connexion" className="v-lien-clair">Se connecter</Link>
          <Link href="/inscription" className="v-btn v-btn-violet v-btn-petit">Essayer gratuitement</Link>
        </header>

        <section id="contenu" className="v-hero v-large">
          <div className="v-hero-texte">
            <span className="v-badge">Gestion de projet pour petites équipes</span>
            <h1>Une date, un tableau, <span className="v-degrade">des décisions notées.</span></h1>
            <p className="v-intro">CapJ aide les équipes de 2 à 20 personnes à tenir leur date de lancement. Sans la lourdeur des gros outils : prêt en 10 minutes, en français, sans formation.</p>
            <div className="v-actions"><Essai /><a href="#comment" className="v-lien-clair">Voir comment ça marche →</a></div>
            <p className="v-note">Sans engagement · Prêt en 10 minutes</p>
          </div>
          <Apercu />
        </section>
      </div>

      <section className="v-large v-deux-col">
        <h2 className="v-h2">Les gros outils sont faits pour les grandes équipes.</h2>
        <div className="v-texte">
          <p>Workflows à configurer, champs personnalisés, schémas de permissions, rapports à paramétrer : une petite équipe passe plus de temps à régler son outil qu'à avancer.</p>
          <p><b>CapJ fait l'inverse.</b> Peu de réglages, des choix par défaut éprouvés, et une seule question au centre : <b>est-ce qu'on tient la date ?</b></p>
        </div>
      </section>

      <section id="fonctions" className="v-gris">
        <div className="v-large v-section">
          <h2 className="v-h2">Tout ce qu'il faut pour tenir une date. Rien de plus.</h2>
          <ol className="v-principes">
            {FONCTIONS.map(([titre, texte], i) => (
              <li key={titre}><span className="v-num">0{i + 1}</span><h3>{titre}</h3><p>{texte}</p></li>
            ))}
          </ol>
        </div>
      </section>

      <section id="comment" className="v-large v-section">
        <h2 className="v-h2">Trois étapes, et votre équipe est au travail.</h2>
        <ol className="v-etapes">
          {ETAPES.map(([titre, texte], i) => (
            <li key={titre}><span className="v-num v-violet">0{i + 1}</span><h3>{titre}</h3><p>{texte}</p></li>
          ))}
        </ol>
      </section>

      <section className="v-gris">
        <div className="v-large v-deux-col">
          <div className="v-texte">
            <h2 className="v-h2">Ce que CapJ ne fera pas, volontairement.</h2>
            <p>Chaque fonction ajoutée est un réglage de plus à apprendre. Nous préférons rester simples.</p>
          </div>
          <ul className="v-sans">{SANS.map((s) => <li key={s}>{s}</li>)}</ul>
        </div>
      </section>

      <section id="tarifs" className="v-large v-section">
        <div className="v-texte">
          <h2 className="v-h2">Un prix par équipe, pas par personne.</h2>
          <p>30 jours d'essai gratuit. 2 mois offerts en paiement annuel. Prix hors taxes, par mois.</p>
        </div>
        <div className="v-offres">
          {OFFRES.map((o) => (
            <div key={o.nom} className={`v-offre${o.vedette ? ' vedette' : ''}`}>
              <div className="row"><h3>{o.nom}</h3>{o.vedette && <span className="v-badge v-badge-clair">Le plus choisi</span>}</div>
              <div className="v-prix">{o.prix}<span> HT / mois</span></div>
              <p>{o.membres}<br />{o.projets}</p>
              <Essai className={`v-btn ${o.vedette ? 'v-btn-violet' : 'v-btn-contour'}`} />
            </div>
          ))}
        </div>
      </section>

      <section id="questions" className="v-gris">
        <div className="v-etroit v-section">
          <h2 className="v-h2">Questions fréquentes</h2>
          <div>
            {FAQ.map(([q, r], i) => (
              <details key={q} open={i === 0} className="v-faq"><summary>{q}</summary><p>{r}</p></details>
            ))}
          </div>
        </div>
      </section>

      <section className="v-nuit">
        <div className="v-large v-section v-final">
          <h2>Votre prochaine date mérite mieux qu'un tableur.</h2>
          <Essai />
        </div>
      </section>

      <footer className="v-pied v-large">
        <span className="v-marque-texte">CapJ</span>
        <span>Une solution <a href="https://tala-solution.com" rel="noopener">TALA</a></span>
        <span className="spacer" />
        <a href="mailto:contact@tala-solution.com">Contact</a>
        <Link href="/connexion">Se connecter</Link>
      </footer>
    </div>
  );
}

// Aperçu de l'application (illustration, pas de vraies données).
function Apercu() {
  const carte = (t: string, cls = '') => <div className={`v-carte ${cls}`}>{t}</div>;
  return (
    <div className="v-apercu" role="img" aria-label="Aperçu de CapJ : un projet à J-42, sa courbe d'avancement et son tableau">
      <div className="v-apercu-tete">
        <div><div className="v-petit">Lancement du site</div><div className="v-jx">J-42</div></div>
        <div className="v-petit"><b>29</b> jours ouvrés<br /><b>18 / 31</b> tickets faits</div>
        <svg aria-hidden="true" width="150" height="56" viewBox="0 0 150 56" fill="none" className="v-courbe">
          <path d="M4 6 L146 52" stroke="#D5DBE5" strokeWidth="2" strokeDasharray="4 4" />
          <path d="M4 6 C30 10 50 14 70 22 S110 36 120 40" stroke="#5B3FE0" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>
      <div className="v-barre"><span style={{ width: '58%' }} /></div>
      <div className="v-colonnes">
        <div><span className="status s0">À faire <span className="n">6</span></span>{carte('Page tarifs')}{carte('Mentions légales')}</div>
        <div><span className="status s1">En cours <span className="n">2</span></span>{carte('Paiement en ligne', 'sel')}{carte('Formulaire de contact')}</div>
        <div><span className="status s3">Fait <span className="n">18</span></span>{carte('Maquettes validées', 'fait')}{carte('Nom de domaine', 'fait')}</div>
      </div>
      <div className="v-decision"><b>Décision du 12 mars :</b> le blog passe en « Plus tard » pour tenir la date.</div>
    </div>
  );
}
