// Pages légales de CapJ : mentions légales, conditions générales d'utilisation (CGU) et politique de confidentialité.
// Inspirées des pages de tala-solution.com (même éditeur : SAS TALA). Textes à faire valider par un juriste
// avant l'ouverture des ventes. Accessibles à tous, connecté ou non.
import { useEffect, useState, type ReactNode } from 'react';
import { MESURE_ECRANS } from '../../../server/reglages';
import { oppose, opposer } from '../mesure';
import { Link } from '../router';
import { pagePublique, pagesDuGroupe } from '../seo';
import { MenuPublic } from './Menu';

const MISE_A_JOUR = '3 décembre 2026';
const MAJ_CONFIDENTIALITE = '28 décembre 2026';
const CONTACT = 'contact@tala-solution.com';
const Mail = () => <a href={`mailto:${CONTACT}`}>{CONTACT}</a>;

function LegalPage({ path, surtitre, titre, maj = MISE_A_JOUR, children }: { path: string; surtitre: string; titre: string; maj?: string; children: ReactNode }) {
  useEffect(() => { document.title = pagePublique(path)?.title ?? 'CapJ'; }, [path]);
  return (
    <div className="vitrine">
      <a className="skip" href="#contenu">Aller au contenu</a>
      <MenuPublic />
      <main id="contenu" className="v-etroit legal">
        <span className="v-surtitre">{surtitre}</span>
        <h1>{titre}</h1>
        <p className="legal-maj">Dernière mise à jour : {maj}</p>
        {children}
      </main>
      <LegalFooter />
    </div>
  );
}

// Pied de page de toutes les pages publiques : chaque page de contenu y est liée.
export function LegalFooter() {
  const Colonne = ({ titre, groupe }: { titre: string; groupe: 'produit' | 'outils' | 'legal' }) => (
    <nav aria-label={titre}>
      <b>{titre}</b>
      {pagesDuGroupe(groupe).map((p) => <Link key={p.path} href={p.path}>{p.nom}</Link>)}
    </nav>
  );
  return (
    <footer className="v-pied v-large">
      <div className="v-pied-marque">
        <span className="v-marque-texte">CapJ</span>
        <span>Une solution <a href="https://tala-solution.com" rel="noopener">TALA</a></span>
        <Link href="/a-propos">À propos</Link>
        <a href={`mailto:${CONTACT}`}>Contact</a>
      </div>
      <Colonne titre="Produit" groupe="produit" />
      <Colonne titre="Outils gratuits" groupe="outils" />
      <Colonne titre="Informations légales" groupe="legal" />
    </footer>
  );
}

export function MentionsLegales() {
  return (
    <LegalPage path="/mentions-legales" surtitre="Informations légales" titre="Mentions légales" maj={MESURE_ECRANS ? MAJ_CONFIDENTIALITE : undefined}>
      <h2>Éditeur</h2>
      <p>L'application CapJ est éditée par :</p>
      <ul>
        <li>Raison sociale : TALA</li>
        <li>Forme juridique : société par actions simplifiée (SAS) à associé unique</li>
        <li>Capital social : 1 000 euros</li>
        <li>Siège social : 88 rue Erik Satie, 34660 Cournonterral</li>
        <li>Immatriculation : 904 727 898 RCS Montpellier (SIREN 904 727 898)</li>
        <li>N° de TVA intracommunautaire : FR 31 904 727 898</li>
        <li>Téléphone : +33 6 73 81 06 08</li>
        <li>E-mail : <Mail /></li>
      </ul>
      <h2>Directeur de la publication</h2>
      <p>Zahir Kali, président de la SAS TALA.</p>
      <h2>Hébergeur</h2>
      <p>L'application est hébergée par Hostinger International Ltd, 61 Lordou Vironos Street, 6023 Larnaca, Chypre – hostinger.fr.</p>
      <h2>Propriété intellectuelle</h2>
      <p>L'application CapJ, son nom, son logo, ses textes, ses éléments graphiques et son code sont la propriété de la SAS TALA, sauf mention contraire. Toute reproduction ou réutilisation, totale ou partielle, sans autorisation écrite préalable est interdite.</p>
      <p>Les contenus saisis par les utilisateurs (projets, tickets, décisions, pièces jointes) restent la propriété de leurs auteurs et de leur organisation.</p>
      <p>La police de caractères Plus Jakarta Sans est utilisée sous licence SIL Open Font License 1.1.</p>
      <h2>Données personnelles et cookies</h2>
      <p>CapJ ne dépose qu'un cookie de session, indispensable pour rester connecté, et n'utilise {MESURE_ECRANS ? 'aucun traceur publicitaire. La fréquentation est mesurée par des totaux anonymes, sans cookie.' : 'aucun outil de mesure d\'audience ni traceur publicitaire.'} Le traitement des données personnelles est décrit dans la <Link href="/confidentialite">politique de confidentialité</Link>.</p>
      <h2>Conditions d'utilisation</h2>
      <p>L'utilisation de CapJ est régie par les <Link href="/cgu">conditions générales d'utilisation</Link>.</p>
      <h2>Contact</h2>
      <p>Pour toute question : <Mail />.</p>
    </LegalPage>
  );
}

export function Cgu() {
  return (
    <LegalPage path="/cgu" surtitre="Conditions générales" titre="Conditions générales d'utilisation">
      <p>Les présentes conditions générales d'utilisation (« CGU ») encadrent l'accès et l'utilisation de CapJ, service en ligne de gestion de projet édité par la SAS TALA (voir les <Link href="/mentions-legales">mentions légales</Link>). Elles s'appliquent aussi à l'abonnement payant.</p>

      <h2>1. Acceptation</h2>
      <p>La création d'un compte vaut acceptation des CGU. La personne qui crée une organisation déclare avoir le pouvoir d'engager la structure qu'elle représente (entreprise, association, collectif). CapJ est destiné à un usage professionnel ou associatif.</p>

      <h2>2. Le service</h2>
      <p>CapJ permet à une équipe de piloter des projets à date : tableau de tickets, compte à rebours, courbe d'avancement, journal des décisions, pièces jointes et notifications. Le service est fourni en ligne, sans installation. Ses fonctions peuvent évoluer ; une fonction essentielle à l'offre souscrite ne sera pas retirée sans préavis.</p>

      <h2>3. Compte, organisation et rôles</h2>
      <ul>
        <li>L'inscription demande un nom, une adresse e-mail valide (confirmée par un lien) et un mot de passe d'au moins 8 caractères.</li>
        <li>Chaque utilisateur garde ses identifiants confidentiels et prévient TALA sans délai en cas d'usage frauduleux de son compte.</li>
        <li>Une organisation compte au moins un administrateur. Les administrateurs invitent et retirent les membres, gèrent l'abonnement et peuvent supprimer les projets ; les collaborateurs travaillent dans les projets.</li>
        <li>Les membres d'une organisation agissent sous la responsabilité de celle-ci.</li>
      </ul>

      <h2>4. Offre Gratuit</h2>
      <p>Toute nouvelle organisation démarre sur l'offre Gratuit, sans carte bancaire et sans limite de durée, limitée à 3 membres et 2 projets actifs. TALA peut faire évoluer le contenu de cette offre gratuite en prévenant les administrateurs par e-mail au moins 30 jours à l'avance.</p>

      <h2>5. Offres, prix et paiement</h2>
      <ul>
        <li>Les offres et leurs limites (membres, projets actifs) sont présentées sur la page d'accueil et dans la page Abonnement. Les prix sont indiqués hors taxes ; la TVA applicable s'y ajoute.</li>
        <li>Le prix est fixé par organisation, quel que soit le nombre de membres dans la limite de l'offre.</li>
        <li>Le paiement se fait par carte bancaire, par l'intermédiaire d'un prestataire de paiement. CapJ ne conserve pas les numéros de carte.</li>
        <li>Une facture est émise à chaque paiement et reste téléchargeable dans la page Abonnement.</li>
        <li>TALA peut faire évoluer ses prix. Toute hausse est annoncée par e-mail aux administrateurs au moins 30 jours à l'avance et ne s'applique qu'à la période suivante.</li>
      </ul>

      <h2>6. Durée, résiliation et renouvellement</h2>
      <ul>
        <li><b>Paiement mensuel : sans engagement.</b> L'abonnement se renouvelle chaque mois. Il est résiliable à tout moment depuis la page Abonnement, sans frais ; la résiliation prend effet à la fin du mois déjà payé, sans remboursement au prorata.</li>
        <li><b>Paiement annuel : 2 mois offerts.</b> L'abonnement est payé d'avance pour un an et n'est pas remboursable en cours d'année ; l'accès reste ouvert jusqu'à son terme.</li>
        <li><b>Renouvellement de l'abonnement annuel.</b> Il est reconduit automatiquement pour un an. Au moins 45 jours avant l'échéance, les administrateurs reçoivent un e-mail qui rappelle la date de renouvellement et la date limite pour s'y opposer, fixée à la veille de l'échéance. L'opposition se fait sans frais, depuis la page Abonnement ou par e-mail à <Mail />.</li>
        <li><b>Changement d'offre.</b> Il est possible à tout moment et prend effet immédiatement.</li>
        <li><b>Après la fin de l'abonnement.</b> L'organisation revient sur l'offre Gratuit. Ses données sont conservées ; si elle dépasse les limites de cette offre, elle ne peut plus ajouter de membre ni de projet actif tant qu'elle n'est pas revenue sous ces limites ou n'a pas repris une offre payante.</li>
      </ul>

      <h2>7. Règles d'utilisation</h2>
      <p>Les utilisateurs s'engagent à ne pas :</p>
      <ul>
        <li>déposer des contenus illicites, diffamatoires, contrefaisants ou portant atteinte aux droits de tiers ;</li>
        <li>déposer des fichiers malveillants ou tenter d'accéder aux données d'une autre organisation ;</li>
        <li>perturber le fonctionnement du service (envois automatisés massifs, contournement des limites de l'offre) ;</li>
        <li>revendre ou mettre le service à disposition de tiers sans accord écrit de TALA.</li>
      </ul>
      <p>En cas de manquement grave, TALA peut suspendre l'accès concerné après en avoir informé l'organisation, sauf urgence liée à la sécurité du service.</p>

      <h2>8. Vos données</h2>
      <ul>
        <li>L'organisation reste propriétaire des contenus qu'elle dépose. TALA ne les utilise que pour fournir le service.</li>
        <li>Les données de chaque organisation sont isolées de celles des autres organisations.</li>
        <li>Un administrateur peut exporter à tout moment toutes les données de son organisation.</li>
        <li>Pour les données personnelles contenues dans les projets, TALA agit en qualité de sous-traitant de l'organisation au sens du RGPD. Un accord de sous-traitance est disponible sur demande à <Mail />.</li>
        <li>Le traitement des données des utilisateurs est décrit dans la <Link href="/confidentialite">politique de confidentialité</Link>.</li>
      </ul>

      <h2>9. Disponibilité et assistance</h2>
      <p>TALA met en œuvre les moyens raisonnables pour assurer l'accès au service 24 h/24 et 7 j/7 et sauvegarde les données chaque jour. Des interruptions peuvent survenir pour maintenance ou en cas d'incident ; les maintenances prévues sont annoncées autant que possible. L'assistance est assurée par e-mail à <Mail />, les jours ouvrés.</p>

      <h2>10. Responsabilité</h2>
      <p>TALA est tenue d'une obligation de moyens. Elle n'est pas responsable de l'usage que les utilisateurs font du service, ni des contenus qu'ils déposent, ni des conséquences des décisions prises à partir de l'outil. Sauf faute lourde ou intentionnelle, la responsabilité de TALA est limitée aux sommes payées par l'organisation au titre des 12 derniers mois.</p>

      <h2>11. Propriété intellectuelle</h2>
      <p>CapJ et tous ses éléments restent la propriété de la SAS TALA. L'abonnement donne un droit d'utilisation du service, personnel à l'organisation, non exclusif et pour la durée de l'abonnement.</p>

      <h2>12. Modification des CGU</h2>
      <p>TALA peut modifier les CGU. Les administrateurs sont prévenus par e-mail au moins 30 jours avant l'entrée en vigueur d'une modification importante. Une organisation qui la refuse peut résilier son abonnement sans frais avant cette date.</p>

      <h2>13. Droit applicable et litiges</h2>
      <p>Les CGU sont soumises au droit français. En cas de différend, les parties recherchent d'abord une solution amiable. À défaut, et lorsque l'organisation agit en qualité de professionnel, les tribunaux compétents du ressort de Montpellier sont seuls compétents.</p>

      <h2>14. Contact</h2>
      <p>SAS TALA – 88 rue Erik Satie, 34660 Cournonterral – <Mail />.</p>
    </LegalPage>
  );
}

// Refus de la mesure : gardé dans ce navigateur seulement.
function Opposition() {
  const [refuse, setRefuse] = useState(false);
  useEffect(() => { setRefuse(oppose()); }, []);
  return (
    <p>
      <label className="check"><input type="checkbox" checked={refuse} onChange={(e) => { opposer(e.target.checked); setRefuse(oppose()); }} />Ne pas compter mes visites depuis ce navigateur</label>
    </p>
  );
}

export function Confidentialite() {
  return (
    <LegalPage path="/confidentialite" surtitre="Données personnelles" titre="Politique de confidentialité" maj={MAJ_CONFIDENTIALITE}>
      <p>Cette page explique, simplement, quelles données personnelles CapJ traite et ce que nous en faisons, conformément au Règlement général sur la protection des données (RGPD).</p>
      <h2>Responsable du traitement</h2>
      <p>SAS TALA, représentée par Zahir Kali, président – 88 rue Erik Satie, 34660 Cournonterral – <Mail />.</p>
      <p>Pour les données personnelles que les organisations clientes saisissent dans leurs projets (par exemple le nom d'un contact dans un ticket), l'organisation est responsable du traitement et TALA agit comme sous-traitant.</p>
      <h2>Données traitées</h2>
      <ul>
        <li><b>Compte :</b> nom, adresse e-mail, mot de passe (enregistré uniquement sous forme chiffrée et irréversible), préférences (thème, notifications).</li>
        <li><b>Organisation :</b> nom, membres et leurs rôles, invitations, offre souscrite et factures.</li>
        <li><b>Contenus :</b> projets, tickets, descriptions, commentaires, décisions, pièces jointes, historique des modifications.</li>
        <li><b>Données techniques :</b> date de dernière activité de votre compte, et les journaux nécessaires à la sécurité et au bon fonctionnement du service.</li>
        <li><b>Erreurs :</b> quand CapJ rencontre une erreur, son message (sans les valeurs saisies ni les adresses e-mail que nous savons reconnaître), l'écran ou la fonction concernés et la date, sans lien avec votre compte.</li>
        <li><b>Statistiques d'usage :</b> des totaux par jour ou par semaine, sans lien avec votre compte : nombre de projets ou de tickets créés, nombre de comptes revenus{MESURE_ECRANS && <>, écrans consultés, passages d'un écran à l'autre, temps passé, type d'appareil et site de provenance</>}. Le détail de votre navigation n'est pas enregistré.</li>
      </ul>
      <p>Les numéros de carte bancaire sont saisis directement sur la page de paiement de Stripe, notre prestataire de paiement : CapJ ne les voit ni ne les conserve.</p>
      <h2>Finalités et bases légales</h2>
      <ul>
        <li>Fournir le service, gérer les comptes, les organisations et l'abonnement : exécution du contrat (article 6.1.b du RGPD).</li>
        <li>Envoyer les e-mails liés au service (confirmation d'adresse, invitation, assignation, rappel avant renouvellement) : exécution du contrat.</li>
        <li>Envoyer le résumé quotidien : votre choix, modifiable à tout moment dans votre profil.</li>
        <li>Facturer et respecter nos obligations comptables : obligation légale (article 6.1.c).</li>
        <li>Sécuriser le service, corriger ses erreurs, suivre l'activité des comptes et améliorer CapJ à partir de vos retours et de statistiques d'usage : intérêt légitime (article 6.1.f).</li>
      </ul>
      <h2>Destinataires</h2>
      <p>Les données ne sont ni vendues, ni louées, ni utilisées à des fins publicitaires. Elles sont accessibles à l'équipe de TALA pour assurer le service, et aux membres de votre organisation selon leurs droits. Nos sous-traitants :</p>
      <ul>
        <li>Hostinger International Ltd (Chypre) : hébergement de l'application et des données, envoi des e-mails ;</li>
        <li>Stripe Payments Europe, Ltd. (Irlande) : paiement des abonnements et émission des factures.</li>
      </ul>
      <h2>Durées de conservation</h2>
      <ul>
        <li>Compte et contenus : pendant toute la durée d'utilisation du service.</li>
        <li>Projets placés dans la corbeille : 30 jours, puis suppression.</li>
        <li>Factures : 10 ans, durée imposée par la loi.</li>
        <li>Erreurs : 90 jours après leur dernière apparition.</li>
        <li>Statistiques d'usage : 25 mois.</li>
        <li>Sauvegardes : 30 jours.</li>
      </ul>
      <h2>Vos droits</h2>
      <p>Vous disposez d'un droit d'accès, de rectification, d'effacement, de limitation, d'opposition et de portabilité de vos données. Un administrateur peut exporter toutes les données de son organisation depuis l'application. Pour exercer vos droits, écrivez-nous à <Mail /> ; nous répondons dans un délai d'un mois.</p>
      <p>Si vous estimez, après nous avoir contactés, que vos droits ne sont pas respectés, vous pouvez adresser une réclamation à la CNIL : cnil.fr/fr/plaintes.</p>
      <h2>Cookies</h2>
      {MESURE_ECRANS ? (
        <>
          <p>CapJ dépose un seul cookie, strictement nécessaire : le cookie de session qui vous garde connecté. Il n'y a ni traceur publicitaire, ni service externe (les polices de caractères sont hébergées par CapJ).</p>
          <p>La fréquentation est mesurée par CapJ lui-même : à chaque écran ouvert, votre navigateur envoie l'adresse de cet écran et celle de l'écran précédent, sans nom ni contenu de projet, son rang dans la visite et, à votre arrivée, votre site de provenance. Le serveur ajoute 1 à des totaux du jour, par exemple « passages de l'accueil aux tarifs », sans relier ces passages entre eux. Aucun cookie ni identifiant n'est utilisé, et votre adresse IP n'est pas enregistrée dans ces statistiques.</p>
          <Opposition />
        </>
      ) : (
        <p>CapJ dépose un seul cookie, strictement nécessaire : le cookie de session qui vous garde connecté. Il n'y a ni mesure d'audience, ni traceur publicitaire, ni service externe (les polices de caractères sont hébergées par CapJ). C'est pourquoi aucun bandeau de consentement ne vous est présenté.</p>
      )}
      <h2>Sécurité</h2>
      <p>Connexions chiffrées (HTTPS), mots de passe chiffrés, contrôle des droits à chaque requête, isolation des données entre organisations et sauvegardes quotidiennes.</p>
      <h2>Modifications</h2>
      <p>Cette politique peut évoluer. En cas de changement important, les utilisateurs sont prévenus par e-mail.</p>
    </LegalPage>
  );
}
