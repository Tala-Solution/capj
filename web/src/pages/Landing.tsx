// Page vitrine (adresse « / » pour les visiteurs non connectés) : maquette V1 « La date d'abord », fond clair.
// Message central (décidé le 3 décembre 2026) : CapJ fait livrer à l'heure, ce n'est pas qu'un outil.
// Titre : « Une date, un tableau, une livraison à l'heure. »
// Quatre arguments face aux gros outils : une promesse de résultat, des équipes non techniques,
// un forfait par équipe et l'accompagnement TALA. Pas de version bêta : essai gratuit de 30 jours.
import { useEffect, type ReactNode } from 'react';
import { Link } from '../router';
import { Arrow } from '../ui';

const METHODE = [
  ['La date d\'abord', 'Compte à rebours, jours ouvrés restants et courbe d\'avancement visibles en permanence. Si le rythme décroche, CapJ vous propose de sortir un ticket du périmètre plutôt que de repousser la date.', 'horloge'],
  ['Des garde-fous intégrés', 'Limite de tickets en cours par personne, colonnes « Plus tard » et « Parking » : les bonnes pratiques agiles sont dans l\'outil, pas dans un manuel.', 'bouclier'],
  ['Le journal des décisions', 'Ce qui est tranché est noté, avec la raison et qui a décidé. On ne rediscute pas la même question à chaque réunion.', 'journal'],
  ['Prêt en 10 minutes', 'Un modèle de projet, vos tickets collés d\'un coup, votre équipe invitée. En français, sans formation ni administrateur dédié.', 'eclair'],
] as const;
const METIERS = [
  ['Agences', 'Tenir la date promise au client, projet après projet.'],
  ['Événementiel', 'Un salon, un séminaire, un lancement : la date ne bouge pas.'],
  ['Associations et collectifs', 'Coordonner bénévoles et partenaires sans outil compliqué.'],
  ['Startups et TPE', 'Sortir un site, une application ou un produit à l\'heure.'],
];
const ETAPES = [
  ['Créez le projet et sa date', 'Un nom, une date cible, un modèle (logiciel, lancement, événement, marketing). Le compte à rebours démarre.'],
  ['Collez vos tickets', 'Une liste, un ticket par ligne. Glissez-les ensuite de colonne en colonne, à la souris ou au clavier.'],
  ['Invitez l\'équipe', 'Associés, salariés ou freelances reçoivent un lien. Chacun voit les changements des autres en direct.'],
];
const SANS = ['Pas de diagramme de Gantt', 'Pas de saisie du temps passé', 'Pas de workflow à configurer', 'Pas de champs personnalisés à l\'infini', 'Pas de langage de requête', 'Pas de prix par utilisateur'];
// Prix validés le 3 décembre 2026 (HT, par mois, par organisation).
const OFFRES = [
  { nom: 'Démarrage', prix: '19 €', annuel: '190 €', membres: 'Jusqu\'à 5 membres', projets: '3 projets actifs' },
  { nom: 'Équipe', prix: '39 €', annuel: '390 €', membres: 'Jusqu\'à 15 membres', projets: 'Projets illimités', vedette: true },
  { nom: 'Structure', prix: '79 €', annuel: '790 €', membres: 'Jusqu\'à 30 membres', projets: 'Projets illimités' },
];
const FAQ = [
  ['Pour quels projets ?', 'Tout projet qui a une date : un logiciel ou un site, le lancement d\'un produit, un événement, une campagne, un déménagement. Chaque projet a ses propres colonnes, domaines et types de tickets.'],
  ['CapJ remplace-t-il les gros outils de gestion de projet ?', 'Pas pour tout le monde. Si vous avez besoin de workflows sur mesure et de centaines d\'utilisateurs, ils restent faits pour vous. CapJ est fait pour les équipes de 2 à 30 personnes qui veulent livrer à l\'heure sans paramétrage.'],
  ['Puis-je résilier à tout moment ?', 'Oui. En paiement mensuel, il n\'y a aucun engagement : vous résiliez en un clic depuis la page Abonnement, sans frais. L\'abonnement reste actif jusqu\'à la fin du mois déjà payé.'],
  ['Comment fonctionne le paiement annuel ?', 'Vous payez 10 mois pour 12, d\'avance. L\'année en cours n\'est pas remboursable, mais vous gardez l\'accès jusqu\'à son terme. L\'abonnement se renouvelle automatiquement : nous vous prévenons par e-mail 45 jours avant l\'échéance, et vous pouvez vous y opposer jusqu\'à la veille, sans frais.'],
  ['Pouvons-nous récupérer nos données ?', 'Oui. Un admin peut exporter à tout moment toutes les données de son organisation.'],
  ['Que se passe-t-il à la fin de l\'essai ?', 'Sans abonnement, votre espace passe en lecture seule et vos données sont conservées 90 jours.'],
  ['Des freelances peuvent-ils participer ?', 'Oui : invitez-les par e-mail comme collaborateurs. Ils comptent dans le nombre de membres de votre offre.'],
];
const CONTACT = 'mailto:contact@tala-solution.com?subject=CapJ%20-%20D%C3%A9marrage%20accompagn%C3%A9';

const ICONES: Record<string, ReactNode> = {
  horloge: <><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2 2M9 2h6" /></>,
  bouclier: <path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z" />,
  journal: <><path d="M4 4h12l4 4v12H4z" /><path d="M8 12h8M8 16h5" /></>,
  eclair: <path d="M13 2L4 14h7l-1 8 9-12h-7z" />,
};
const Icone = ({ nom }: { nom: string }) => (
  <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{ICONES[nom]}</svg>
);

// Boutons au style de tala-solution.com (« B4 ») : pilule, texte en gras, chevron qui s'allonge en flèche au survol.
const Essai = ({ className = 'v-btn v-btn-violet' }: { className?: string }) => (
  <Link href="/inscription" className={className}>Essayer 30 jours gratuitement<Arrow /></Link>
);

export function Landing() {
  useEffect(() => { document.title = 'CapJ – Une date, un tableau, une livraison à l\'heure'; }, []);

  return (
    <div className="vitrine">
      <a className="skip" href="#contenu">Aller au contenu</a>
      <header className="v-entete v-large">
        <Link href="/" className="v-marque"><img src="/logo.svg" alt="" />CapJ</Link>
        <nav aria-label="Navigation principale" className="v-nav">
          <a href="#methode">La méthode</a><a href="#tarifs">Tarifs</a><a href="#accompagnement">Accompagnement</a><a href="#questions">Questions</a>
        </nav>
        <span className="spacer" />
        <Link href="/connexion" className="v-lien">Se connecter</Link>
        <Link href="/inscription" className="v-btn v-btn-violet v-btn-petit">Essayer gratuitement<Arrow /></Link>
      </header>

      <section id="contenu" className="v-hero v-large">
        <div className="v-hero-texte">
          <span className="v-badge">Plus qu'un outil : une méthode pour tenir vos dates</span>
          <h1>Une date, un tableau, <span className="v-accent">une livraison à l'heure.</span></h1>
          <p className="v-intro">CapJ aide les petites équipes à tenir la date promise : compte à rebours, décisions notées, et quand ça dérape, on ajuste le périmètre, pas la date. Prêt en 10 minutes, en français.</p>
          <div className="v-actions"><Essai /><a href="#methode" className="v-btn v-btn-lien">Découvrir la méthode<Arrow /></a></div>
          <p className="v-note">30 jours d'essai · Sans engagement · Un prix par équipe, pas par personne</p>
        </div>
        <Apercu />
      </section>

      <section className="v-gris">
        <div className="v-large v-deux-col">
          <h2 className="v-h2">Ranger des tâches ne suffit pas à livrer à l'heure.</h2>
          <div className="v-texte">
            <p>Les gros outils de gestion de projet sont faits pour les grandes équipes : workflows à configurer, champs personnalisés, rapports à paramétrer. Une petite équipe y passe plus de temps à régler son outil qu'à avancer, et la date glisse quand même.</p>
            <p><b>CapJ fait l'inverse.</b> Peu de réglages, une méthode intégrée, et une seule question au centre de l'écran : <b>est-ce qu'on tient la date ?</b></p>
          </div>
        </div>
      </section>

      <section id="methode" className="v-large v-section">
        <div className="v-texte">
          <span className="v-surtitre">La méthode CapJ</span>
          <h2 className="v-h2">Tout ce qu'il faut pour tenir une date. Rien de plus.</h2>
        </div>
        <div className="v-cartes">
          {METHODE.map(([titre, texte, icone], i) => (
            <div key={titre} className={`v-carte-fonction c${i}`}>
              <span className="v-ic"><Icone nom={icone} /></span><h3>{titre}</h3><p>{texte}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="v-gris">
        <div className="v-large v-section">
          <div className="v-texte">
            <span className="v-surtitre">Pour qui</span>
            <h2 className="v-h2">Pensé pour les équipes qui ne sont pas des informaticiens.</h2>
            <p>Pas besoin d'un chef de projet ni d'un vocabulaire technique. Des modèles prêts à l'emploi préparent colonnes, domaines et types de tickets : développement logiciel, lancement de produit, événement, marketing.</p>
          </div>
          <ul className="v-metiers">{METIERS.map(([t, d]) => <li key={t}><h3>{t}</h3><p>{d}</p></li>)}</ul>
        </div>
      </section>

      <section className="v-nuit">
        <div className="v-large v-section">
          <h2 className="v-h2">Trois étapes, et votre équipe est au travail.</h2>
          <ol className="v-etapes">
            {ETAPES.map(([titre, texte], i) => (
              <li key={titre}><span className="v-num">0{i + 1}</span><h3>{titre}</h3><p>{texte}</p></li>
            ))}
          </ol>
        </div>
      </section>

      <section className="v-large v-deux-col">
        <div className="v-texte">
          <h2 className="v-h2">Ce que CapJ ne fera pas, volontairement.</h2>
          <p>Chaque fonction ajoutée est un réglage de plus à apprendre. Nous préférons rester simples.</p>
        </div>
        <ul className="v-sans">{SANS.map((s) => <li key={s}>{s}</li>)}</ul>
      </section>

      <section id="tarifs" className="v-gris">
        <div className="v-large v-section">
          <div className="v-texte">
            <h2 className="v-h2">Un prix par équipe, pas par personne.</h2>
            <p>Votre équipe grandit, votre facture ne change pas à chaque arrivée. 30 jours d'essai gratuit, puis paiement mensuel sans engagement, ou annuel avec 2 mois offerts. Prix hors taxes.</p>
          </div>
          <div className="v-offres">
            {OFFRES.map((o) => (
              <div key={o.nom} className={`v-offre${o.vedette ? ' vedette' : ''}`}>
                <div className="row"><h3>{o.nom}</h3>{o.vedette && <span className="v-badge v-badge-petit">Le plus choisi</span>}</div>
                <div className="v-prix">{o.prix}<span> HT / mois</span></div>
                <p className="v-annuel">ou {o.annuel} HT / an (2 mois offerts)</p>
                <p>{o.membres}<br />{o.projets}</p>
                <Essai />
              </div>
            ))}
          </div>
          <div className="v-conditions">
            <div>
              <h3>Mensuel : sans engagement</h3>
              <ul>
                <li>Résiliable à tout moment, en un clic, sans frais.</li>
                <li>La résiliation prend effet à la fin du mois déjà payé.</li>
              </ul>
            </div>
            <div>
              <h3>Annuel : 2 mois offerts</h3>
              <ul>
                <li>Payé d'avance ; l'année en cours n'est pas remboursable, l'accès reste ouvert jusqu'à son terme.</li>
                <li>Renouvelé automatiquement : un e-mail vous prévient 45 jours avant l'échéance, et vous pouvez vous y opposer jusqu'à la veille.</li>
              </ul>
            </div>
            <div>
              <h3>Dans tous les cas</h3>
              <ul>
                <li>Changement d'offre immédiat, à tout moment.</li>
                <li>Sans abonnement, vos données restent consultables et conservées 90 jours.</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section id="accompagnement" className="v-large v-deux-col">
        <div className="v-texte">
          <span className="v-surtitre">Accompagnement</span>
          <h2 className="v-h2">Pas seuls face à l'outil.</h2>
          <p>CapJ est conçu par TALA, qui accompagne les petites structures dans leurs projets. Si vous le souhaitez, nous lançons votre premier projet avec vous.</p>
        </div>
        <ul className="v-accomp">
          <li><h3>Démarrage accompagné</h3><p>Une demi-journée avec votre équipe : premier projet, date cible, règles du jeu et premières décisions.</p></li>
          <li><h3>Ateliers méthode</h3><p>Pour les équipes qui veulent aller plus loin : prioriser, tenir un périmètre, mener des points courts.</p></li>
          <li className="v-accomp-cta"><p>En option, sur devis.</p><a href={CONTACT} className="v-btn v-btn-violet">Nous contacter<Arrow /></a></li>
        </ul>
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

      <section className="v-large v-section">
        <div className="v-final">
          <h2>Votre prochaine date mérite mieux qu'un tableur.</h2>
          <Essai className="v-btn v-btn-blanc" />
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
