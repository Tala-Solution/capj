// Page vitrine (adresse « / » pour les visiteurs non connectés) : maquette V1 « La date d'abord », fond clair.
// Message central (décidé le 3 décembre 2026) : CapJ fait livrer à l'heure, ce n'est pas qu'un outil.
// Titre : « Une date, un tableau, une livraison à l'heure. »
// Quatre arguments face aux gros outils : une promesse de résultat, des équipes non techniques,
// un forfait par équipe et l'accompagnement TALA. Pas de version bêta : essai gratuit de 14 jours, prolongeable sur demande.
import { useEffect } from 'react';
import { Link } from '../router';
import { Arrow } from '../ui';
import { LegalFooter } from './Legal';

// « Pour qui » : des exemples présentés comme tels (pas de faux témoignages).
const EXEMPLES = [
  { jx: 'J-23 · Site du client', cls: 's1', modele: 'Développement logiciel', titre: 'Une agence de six personnes livre le site d\'un client le 3 avril.', texte: 'Le client ajoute une demande chaque semaine. Chacune est notée : acceptée, ou repoussée après la mise en ligne, avec la raison. Personne ne promet ce qui ne tiendra pas dans la date.', grand: true },
  { jx: 'J-41 · Festival', cls: 's3', modele: 'Événement', titre: 'Une association organise son festival du 21 juin.', texte: 'Les bénévoles passent une soirée par semaine. En ouvrant CapJ, chacun voit tout de suite ce qui l\'attend.' },
  { jx: 'J-9 · Version 1', cls: 's2', modele: 'Lancement de produit', titre: 'Une startup sort son application devant ses premiers clients.', texte: 'Trois développeurs, une designer, une date annoncée. La courbe dit chaque matin si on la tient.' },
];
const ETAPES = [
  ['Créez le projet et sa date', 'Un nom, une date cible, un modèle (logiciel, lancement, événement, marketing). Le compte à rebours démarre.'],
  ['Collez vos tickets', 'Une liste, un ticket par ligne. Glissez-les ensuite de colonne en colonne, à la souris ou au clavier.'],
  ['Invitez l\'équipe', 'Associés, salariés ou freelances reçoivent un lien. Chacun voit les changements des autres en direct.'],
];
// « Nos choix » : ce que CapJ ne fera pas, et pourquoi (positionnement face aux gros outils).
const CHOIX = [
  ['Diagramme de Gantt', 'Une date, une courbe et un tableau suffisent pour savoir si l\'on est en retard. Les dépendances en cascade, c\'est pour les chantiers de cent personnes.'],
  ['Saisie du temps passé', 'On mesure ce qui est fini, pas les heures. Personne ne remplit de feuille de temps dans CapJ.'],
  ['Workflows à dessiner', 'Les colonnes se renomment en deux clics. Il n\'y a pas d\'états, de transitions ni de règles à configurer.'],
  ['Champs personnalisés à l\'infini', 'Un ticket a un titre, un responsable, un domaine, un type et une taille. On n\'a jamais eu besoin de plus.'],
  ['Prix par utilisateur', 'Accueillir un freelance pour deux semaines ne doit pas faire monter la facture.'],
];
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
  ['Que se passe-t-il à la fin de l\'essai ?', 'Sans abonnement, votre espace passe en lecture seule et vos données sont conservées 90 jours : rien n\'est perdu si vous choisissez une offre plus tard.'],
  ['14 jours ne suffisent pas à mon équipe ?', 'Écrivez-nous à contact@tala-solution.com : nous prolongeons volontiers l\'essai de 14 jours, le temps que toute l\'équipe ait pu juger sur un vrai projet.'],
  ['Des freelances peuvent-ils participer ?', 'Oui : invitez-les par e-mail comme collaborateurs. Ils comptent dans le nombre de membres de votre offre.'],
];
const CONTACT = 'mailto:contact@tala-solution.com?subject=CapJ%20-%20D%C3%A9marrage%20accompagn%C3%A9';

const Essai = ({ className = 'v-btn v-btn-violet' }: { className?: string }) => (
  <Link href="/inscription" className={className}>Essayer 14 jours gratuitement<Arrow /></Link>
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
          <p className="v-note">14 jours d'essai · Sans engagement · Un prix par équipe, pas par personne</p>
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

      {/* La méthode : des situations vécues, chacune avec un fragment d'écran de CapJ (illustration). */}
      <section id="methode" className="v-large v-section v-methode">
        <div className="v-texte">
          <span className="v-surtitre">La méthode CapJ</span>
          <h2 className="v-h2">Ce que CapJ fait quand la date approche.</h2>
        </div>

        <div className="v-situation v-situation-une">
          <div className="v-situation-texte">
            <span className="v-jour">J-18</span>
            <h3>La courbe décroche.</h3>
            <p>Deux jours de suite au-dessus du rythme prévu. CapJ vous le signale et vous demande quoi sortir du périmètre. La date, elle, ne bouge pas.</p>
          </div>
          <div className="v-ecran" role="img" aria-label="Écran de CapJ : courbe d'avancement au-dessus du rythme idéal et bandeau proposant de sortir un ticket du périmètre">
            <div className="v-ecran-tete"><b>Avancement · Lancement du site</b><span>12 tickets restants</span></div>
            <svg aria-hidden="true" viewBox="0 0 420 130" width="100%" height="130" fill="none">
              <path d="M10 14 L410 120" stroke="#D5DBE5" strokeWidth="2" strokeDasharray="5 5" />
              <path d="M10 14 C70 18 120 26 170 38 S250 58 290 70" stroke="#5B3FE0" strokeWidth="3" strokeLinecap="round" />
              <circle cx="290" cy="70" r="5" fill="#D9488F" />
              <text x="300" y="64" fontSize="11" fill="#B0306F" fontWeight="700">2 jours au-dessus</text>
            </svg>
            <div className="v-alerte-rose">
              <span className="v-point" aria-hidden="true" />
              <div><b>Le rythme ne suffit plus pour tenir le 14 mars.</b> Sortir un ticket du périmètre ?
                <span className="v-choix"><span>Blog → Plus tard</span><span>Newsletter → Plus tard</span></span>
              </div>
            </div>
          </div>
        </div>

        <div className="v-situation">
          <div className="v-ecran v-ecran-bord" role="img" aria-label="Écran de CapJ : alerte indiquant que Souad a trois tickets en cours pour une limite de deux">
            <span className="status s1">En cours <span className="n">5</span></span>
            <div className="v-carte">Paiement en ligne</div>
            <div className="v-carte">Formulaire de contact</div>
            <div className="v-carte v-carte-alerte"><span>Page tarifs</span><b>Souad : 3 en cours, limite 2</b></div>
          </div>
          <div className="v-situation-texte">
            <h3>Personne ne court cinq lièvres à la fois.</h3>
            <p>Au troisième ticket « en cours », CapJ prévient. Rien n'est bloqué, mais tout le monde le voit.</p>
          </div>
        </div>

        <div className="v-situation v-inverse">
          <div className="v-ecran v-ecran-bord" role="img" aria-label="Écran de CapJ : une décision du journal avec sa raison et son auteur">
            <span className="v-petit">12 mars · décidé par Zahir</span>
            <b className="v-decision-titre">Le blog passe en « Plus tard ».</b>
            <span className="v-petit"><b>Pourquoi :</b> trois articles à écrire, aucun n'est nécessaire pour ouvrir les ventes. On les publie en avril.</span>
          </div>
          <div className="v-situation-texte">
            <h3>« On avait dit quoi, déjà ? »</h3>
            <p>La réponse est dans le journal : ce qui a été décidé, pourquoi, et par qui. La discussion ne repart pas de zéro à chaque réunion.</p>
          </div>
        </div>

        <div className="v-situation">
          <div className="v-ecran v-ecran-nuit" role="img" aria-label="Écran de CapJ : une liste collée, un ticket par ligne, qui devient huit tickets">
            <span>Maquette de la page d'accueil</span><span>Inscription et connexion</span><span>Paiement en ligne</span><span>Pages légales</span><span className="v-gris-txt">…</span>
            <span className="v-ajoutes">8 tickets ajoutés</span>
          </div>
          <div className="v-situation-texte">
            <h3>Lundi, 9 h : le projet est prêt.</h3>
            <p>Vous collez votre liste, un ticket par ligne. Vous invitez l'équipe. C'est tout.</p>
          </div>
        </div>

        <figure className="v-fondateur">
          <span className="v-initiales" aria-hidden="true">ZK</span>
          <div>
            <blockquote>« CapJ est né du tableau qu'on utilisait chez TALA pour tenir nos propres dates. On en a gardé les règles qui marchaient, et rien d'autre. »</blockquote>
            <figcaption>Zahir Kali, fondateur de TALA</figcaption>
          </div>
        </figure>
      </section>

      <section className="v-gris">
        <div className="v-large v-section">
          <div className="v-texte">
            <span className="v-surtitre">Pour qui</span>
            <h2 className="v-h2">Des équipes qui ont une date, et pas de chef de projet.</h2>
            <p>Trois exemples parmi d'autres. Aucun n'a besoin de savoir ce qu'est un « sprint ».</p>
          </div>
          <div className="v-exemples">
            {EXEMPLES.map((e) => (
              <article key={e.jx} className={`v-exemple${e.grand ? ' grand' : ''}`}>
                <div className="row"><span className={`status ${e.cls}`}>{e.jx}</span><span className="status s0">Modèle « {e.modele} »</span></div>
                <h3>{e.titre}</h3>
                <p>{e.texte}</p>
              </article>
            ))}
          </div>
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

      <section className="v-large v-section">
        <div className="v-texte">
          <span className="v-surtitre">Nos choix</span>
          <h2 className="v-h2">Ce que vous ne trouverez pas dans CapJ.</h2>
          <p>On nous les demandera. On dira non, et voici pourquoi.</p>
        </div>
        <ul className="v-choix-liste">
          {CHOIX.map(([non, raison]) => <li key={non}><s>{non}</s><span>{raison}</span></li>)}
        </ul>
        <p className="v-texte-p">Si votre équipe a besoin de tout ça, les grands outils de gestion de projet le font très bien. CapJ fait autre chose : vous aider à livrer à la date prévue.</p>
      </section>

      <section id="tarifs" className="v-gris">
        <div className="v-large v-section">
          <div className="v-texte">
            <h2 className="v-h2">Un prix par équipe, pas par personne.</h2>
            <p>Votre équipe grandit, votre facture ne change pas à chaque arrivée. 14 jours d'essai gratuit, puis paiement mensuel sans engagement, ou annuel avec 2 mois offerts. Prix hors taxes.</p>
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

      <LegalFooter />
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
