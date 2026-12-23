// Page vitrine (adresse « / » pour les visiteurs non connectés).
// Version « plus d'images, moins de texte » validée le 4 décembre 2026 (maquette « Recommandation : A + B + C ») :
// la vraie capture du tableau en tête, avant / avec CapJ, une semaine en quatre écrans, tarifs compacts, FAQ.
// Les captures (web/public/vitrine) viennent d'un projet de démonstration, sans aucune donnée réelle.
// Message central : CapJ fait livrer à l'heure. Depuis le 6 décembre 2026 : plus d'essai, l'offre Gratuit n'a pas de limite de durée.
// Depuis le 23 décembre 2026 : la connexion à Claude (MCP) est annoncée en tête et montrée en trois scènes animées (LandingClaude.tsx).
import { useEffect } from 'react';
import { Link } from '../router';
import { Arrow } from '../ui';
import { SectionClaude } from './LandingClaude';
import { LegalFooter } from './Legal';

// Prix validés le 6 décembre 2026 (HT, par mois, par organisation). Offre Gratuit : sans limite de durée.
const OFFRES: { nom: string; prix: string; annuel: string | null; membres: string; projets: string; vedette?: boolean }[] = [
  { nom: 'Gratuit', prix: '0 €', annuel: null, membres: 'Jusqu\'à 5 membres', projets: '3 projets actifs' },
  { nom: 'Équipe', prix: '19 €', annuel: '190 €', membres: 'Jusqu\'à 15 membres', projets: '10 projets actifs' },
  { nom: 'Structure', prix: '29 €', annuel: '290 €', membres: 'Jusqu\'à 30 membres', projets: 'Projets illimités', vedette: true },
  { nom: 'Illimité', prix: '59 €', annuel: '590 €', membres: 'Membres illimités', projets: 'Projets illimités' },
];
const FAQ = [
  ['Pour quels projets ?', 'Tout projet qui a une date : un logiciel ou un site, le lancement d\'un produit, un événement, une campagne, un déménagement. Chaque projet a ses propres colonnes, domaines et types de tickets.'],
  ['CapJ remplace-t-il les gros outils de gestion de projet ?', 'Pas pour tout le monde. Si vous avez besoin de workflows sur mesure et de centaines d\'utilisateurs, ils restent faits pour vous. CapJ est fait pour les équipes de 2 à 30 personnes qui veulent livrer à l\'heure sans paramétrage.'],
  ['Puis-je résilier à tout moment ?', 'Oui. En paiement mensuel, il n\'y a aucun engagement : vous résiliez en un clic depuis la page Abonnement, sans frais. L\'abonnement reste actif jusqu\'à la fin du mois déjà payé.'],
  ['Comment fonctionne le paiement annuel ?', 'Vous payez 10 mois pour 12, d\'avance. L\'année en cours n\'est pas remboursable, mais vous gardez l\'accès jusqu\'à son terme. L\'abonnement se renouvelle automatiquement : nous vous prévenons par e-mail 45 jours avant l\'échéance, et vous pouvez vous y opposer jusqu\'à la veille, sans frais.'],
  ['Pouvons-nous récupérer nos données ?', 'Oui. Un admin peut exporter à tout moment toutes les données de son organisation.'],
  ['Que faut-il pour connecter Claude ?', 'Un compte Claude et un compte CapJ. Le connecteur MCP fonctionne sur claude.ai, dans l\'application de bureau et avec Claude Code. L\'offre gratuite de Claude suffit, avec un seul connecteur personnalisé. Dans une offre Claude Team ou Enterprise, un propriétaire doit d\'abord ajouter le connecteur pour l\'organisation.'],
  ['Que peut faire Claude dans mes projets ?', 'Lire vos projets, puis créer, modifier, déplacer, commenter et supprimer des tickets, avec les mêmes droits que vous. Chacun connecte son propre compte. Les contenus que Claude lit sont transmis à Anthropic, son éditeur. Vous coupez l\'accès à tout moment dans « Mon profil ».'],
  ['L\'offre Gratuit est-elle limitée dans le temps ?', 'Non : sans carte bancaire et sans limite de durée, jusqu\'à 5 membres et 3 projets actifs. Passez à une offre payante quand votre équipe grandit.'],
  ['Que se passe-t-il si je résilie ?', 'À la fin de la période payée, votre organisation revient sur l\'offre Gratuit. Rien n\'est supprimé ; au-delà de 5 membres et 3 projets actifs, vous ne pouvez simplement plus en ajouter.'],
  ['Des freelances peuvent-ils participer ?', 'Oui : invitez-les par e-mail comme collaborateurs. Ils comptent dans le nombre de membres de votre offre.'],
];
const CONTACT = 'mailto:contact@tala-solution.com?subject=CapJ%20-%20D%C3%A9marrage%20accompagn%C3%A9';

const Essai = ({ className = 'v-btn v-btn-violet' }: { className?: string }) => (
  <Link href="/inscription" className={className}>Commencer gratuitement<Arrow /></Link>
);

// Une semaine avec CapJ : un écran par moment (captures 800 × 600).
const SEMAINE = [
  { jour: 'Lundi', img: 'saisie', alt: 'Une liste de six lignes collée dans la fenêtre « Nouveau ticket »', titre: 'On colle la liste.', texte: 'Le projet est prêt.' },
  { jour: 'Mardi', img: 'ticket', alt: 'Un ticket ouvert dans le panneau de droite : responsable, domaine, colonne', titre: 'Chacun glisse ses cartes.', texte: 'Tout le monde le voit en direct.' },
  { jour: 'Jeudi', img: 'courbe', alt: 'La courbe d\'avancement passe sous le rythme idéal', titre: 'La courbe répond.', texte: 'On tient la date, ou CapJ prévient.' },
  { jour: 'Vendredi', img: 'decisions', alt: 'Le journal des décisions : le blog part en réserve, avec la raison', titre: 'On tranche, c\'est noté.', texte: 'Le blog attendra février.' },
];

export function Landing() {
  useEffect(() => { document.title = 'CapJ – Une date, un tableau, une livraison à l\'heure'; }, []);

  return (
    <div className="vitrine">
      <a className="skip" href="#contenu">Aller au contenu</a>
      <header className="v-barre"><div className="v-entete v-large">
        <Link href="/" className="v-marque"><img src="/logo.svg" alt="" />CapJ</Link>
        <nav aria-label="Navigation principale" className="v-nav">
          <a href="#claude">Avec Claude</a><a href="#semaine">Comment ça marche</a><a href="#tarifs">Tarifs</a><a href="#questions">Questions</a>
        </nav>
        <span className="spacer" />
        <Link href="/connexion" className="v-lien">Se connecter</Link>
        <Link href="/inscription" className="v-btn v-btn-violet v-btn-petit">Essayer<span className="v-cache-mobile">{' '}gratuitement</span><Arrow /></Link>
      </div></header>

      {/* Héros : un titre, une ligne, et la vraie capture du tableau, annotée */}
      <section id="contenu" className="v-heros">
        <div className="v-large v-heros-texte">
          <a href="#claude" className="v-annonce"><b>Nouveau</b>Gérez vos tickets depuis Claude<Arrow /></a>
          <h1>Une date, un tableau, <span className="v-accent">une livraison à l'heure.</span></h1>
          <p className="v-intro">Le tableau de projet que votre équipe comprend en une minute.</p>
          <div className="v-actions"><Essai /><a href="#semaine" className="v-btn v-btn-contour">Voir comment ça marche</a></div>
          <p className="v-note">Sans carte bancaire · Prêt en 10 minutes · En français</p>
        </div>
        <div className="v-capture">
          <figure>
            <div className="v-navigateur" aria-hidden="true"><span /><span /><span /><em>capj.fr/projets/lancement-du-site</em></div>
            {/* Animation en boucle (18 s) : une carte glisse de « En cours » à « Fait », le compteur passe à 19 / 29,
                puis le curseur ouvre l'onglet Pilotage (la courbe), l'onglet Décisions (défilement jusqu'au journal)
                et revient au tableau. Vraies captures superposées + la carte et un curseur qui se déplacent. */}
            <div className="v-ecran">
              <img src="/vitrine/tableau.webp" width="2240" height="1400" fetchPriority="high"
                alt="Le tableau de CapJ : un projet à J-42, sa réserve et ses colonnes À faire, En cours, À tester et Fait. Une carte glisse de En cours à Fait, le compteur passe à 19 tickets faits sur 29, puis on voit la courbe d'avancement et le journal des décisions." />
              <img className="v-anim v-anim-pendant" src="/vitrine/tableau-pendant.webp" width="2240" height="1400" alt="" aria-hidden="true" />
              <img className="v-anim v-anim-apres" src="/vitrine/tableau-apres.webp" width="2240" height="1400" alt="" aria-hidden="true" />
              <img className="v-anim v-anim-pilotage" src="/vitrine/tableau-pilotage.webp" width="2240" height="1400" alt="" aria-hidden="true" />
              <div className="v-anim v-anim-decisions" aria-hidden="true">
                <img className="v-anim-defile" src="/vitrine/tableau-decisions.webp" width="2240" height="1925" alt="" />
                <img className="v-anim-barre" src="/vitrine/tableau-barre.webp" width="2240" height="114" alt="" />
              </div>
              <img className="v-anim v-anim-carte" src="/vitrine/carte.webp" width="379" height="207" alt="" aria-hidden="true" />
              <span className="v-anim v-anim-compteur" aria-hidden="true" />
              <svg className="v-anim v-anim-curseur" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3l14 8-6 1.6L10 19z" fill="#0A2540" stroke="#FFFFFF" strokeWidth="1.5" strokeLinejoin="round" /></svg>
              <span className="v-bulle v-bulle-3">Glissez une carte : c'est noté</span>
            </div>
          </figure>
          <span className="v-bulle v-bulle-1">Le compte à rebours, toujours sous les yeux</span>
          <span className="v-bulle v-bulle-2">La réserve : les idées sans date</span>
        </div>
      </section>

      <section className="v-nuit" aria-label="CapJ en trois chiffres">
        <ul className="v-chiffres v-large">
          <li><b>10 min</b><span>pour démarrer un projet</span></li>
          <li><b>0</b><span>workflow à configurer</span></li>
          <li><b>1 prix</b><span>par équipe, pas par personne</span></li>
        </ul>
      </section>

      <SectionClaude />

      {/* Avant / avec CapJ : l'illustration fait le discours */}
      <section className="v-gris">
        <div className="v-large v-section">
          <h2 className="v-h2 v-centre">Moins d'outils, plus de projet livré.</h2>
          <div className="v-avant-avec">
            <div className="v-avant">
              <p className="v-etiquette">Avant</p>
              <div className="v-fouillis" role="img" aria-label="Un tableur plein d'erreurs, des messages « On en est où ? », des post-it et un fil d'e-mails">
                <div className="v-tableur"><div>planning_v12_FINAL(2).xlsx</div>
                  <div className="v-cellules">{['Tâche', 'Qui', 'Date', '%', 'Site', '?', '#REF!', '80', 'Paiement', 'Malik', '??', '10'].map((c, i) => <span key={i} className={c === '#REF!' ? 'err' : undefined}>{c}</span>)}</div>
                </div>
                <span className="v-msg v-msg-1">On en est où, finalement ?</span>
                <span className="v-msg v-msg-2">Qui fait le paiement ?</span>
                <span className="v-postit v-postit-1">Ne pas oublier les CGV !!</span>
                <span className="v-postit v-postit-2">Blog : on garde ?</span>
                <span className="v-mail"><b>RE: RE: TR: planning</b><br />14 messages non lus</span>
              </div>
              <p>Un tableur, trois conversations, des post-it. Personne ne sait si la date tient.</p>
            </div>
            <div className="v-avec">
              <p className="v-etiquette">Avec CapJ</p>
              <img src="/vitrine/colonnes.webp" width="1200" height="389" loading="lazy" alt="Les colonnes du tableau CapJ : réserve, à faire, en cours, à tester, fait" />
              <p>Un seul tableau. Chacun voit ce qu'il a à faire, et le compte à rebours répond à la question.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Une semaine avec CapJ : quatre moments, quatre écrans */}
      <section id="semaine" className="v-large v-section">
        <div className="v-texte v-centre">
          <h2 className="v-h2">Une semaine avec CapJ.</h2>
          <p>Quatre moments, quatre écrans. Rien d'autre à apprendre.</p>
        </div>
        <ol className="v-semaine">
          {SEMAINE.map((j) => (
            <li key={j.jour}>
              <span className="v-pastille" aria-hidden="true" />
              <span className="v-jour-nom">{j.jour}</span>
              <img src={`/vitrine/${j.img}.webp`} width="800" height="600" loading="lazy" alt={j.alt} />
              <p><b>{j.titre}</b> {j.texte}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="tarifs" className="v-gris">
        <div className="v-large v-section">
          <h2 className="v-h2 v-centre">Un prix par équipe.</h2>
          <div className="v-offres">
            {OFFRES.map((o) => (
              <div key={o.nom} className={`v-offre${o.vedette ? ' vedette' : ''}`}>
                <h3>{o.nom}{o.vedette && <span className="v-recommande">Recommandé</span>}</h3>
                <div className="v-prix">{o.prix}{o.annuel && <span> HT / mois</span>}</div>
                <p>{o.membres} · {o.projets}</p>
                <p className="v-annuel">{o.annuel ? `ou ${o.annuel} HT / an (2 mois offerts)` : 'Sans carte bancaire, sans limite de durée'}</p>
              </div>
            ))}
          </div>
          <p className="v-texte-p v-centre">Offre Gratuit sans limite de durée · Sans engagement · 2 mois offerts en annuel · <a href="#questions" className="v-souligne">Toutes les conditions</a></p>
          <p className="v-texte-p v-centre">Besoin d'aide pour démarrer ? TALA lance votre premier projet avec vous, sur devis. <a href={CONTACT} className="v-souligne">Nous contacter</a></p>
        </div>
      </section>

      <section id="questions">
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
