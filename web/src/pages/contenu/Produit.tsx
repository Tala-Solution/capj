// Pages publiques « produit » : le logiciel, le Kanban, la connexion à Claude, les tarifs, à propos.
// Rien d'annoncé ici qui n'existe pas dans l'application. Titres et descriptions : seo.ts.
import { Fragment } from 'react';
import { EFFECTIFS, OFFRES, PAR_UTILISATEUR, RELEVE_LE } from '../../offres';
import { Link } from '../../router';
import { Arrow } from '../../ui';
import { ACopier, Commencer, CONTACT, PageContenu, Questions, Tableau } from './Cadre';

export function LogicielGestionProjet() {
  return (
    <PageContenu path="/logiciel-gestion-projet" titre="Le logiciel de gestion de projet qui part de la date de livraison"
      intro="Vous fixez la date, CapJ la garde sous les yeux de tous. Le compte à rebours, le tableau et la courbe d'avancement répondent à une seule question : est-ce que la date tient ?"
      actions={<><Commencer /><Link href="/tarifs" className="v-btn v-btn-contour">Voir les tarifs</Link></>}
      voirAussi={['/tableau-kanban-en-ligne', '/gestion-projet-claude', '/tarifs', '/retroplanning', '/kpi-gestion-de-projet']}>
      <h2>Tout part de la date de livraison</h2>
      <p>Un site ou un logiciel, le lancement d'un produit, un événement, une campagne, un déménagement : ces projets ont tous une date à tenir. La plupart des outils commencent par la liste des tâches, et la date finit oubliée dans un coin. CapJ fait l'inverse : la date de livraison est affichée en haut du projet, et l'avancement se mesure par rapport à elle.</p>
      <h2>Ce que CapJ prend en charge</h2>
      <ul>
        <li><b>Le travail à faire :</b> un <Link href="/tableau-kanban-en-ligne">tableau Kanban</Link> avec un responsable, une taille et un domaine par ticket. Vous collez une liste, chaque ligne devient un ticket.</li>
        <li><b>La date :</b> un compte à rebours en jours et en jours ouvrés, jours fériés français exclus, et des étapes datées appelées « caps ».</li>
        <li><b>L'avancement :</b> une courbe compare le reste à faire au rythme idéal. Si elle décroche, une alerte s'affiche.</li>
        <li><b>Les décisions :</b> un journal garde ce qui a été décidé, par qui et pourquoi.</li>
        <li><b>L'équipe :</b> invitations par e-mail, commentaires, pièces jointes et mise à jour du tableau en direct.</li>
        <li><b>L'assistant :</b> un <Link href="/gestion-projet-claude">connecteur pour Claude</Link> crée et déplace vos tickets depuis une conversation.</li>
      </ul>
      <img className="g-capture" src="/vitrine/tableau.webp" width="2240" height="1400" loading="lazy" alt="Le tableau d'un projet dans CapJ : compte à rebours, avancement, réserve et colonnes À faire, En cours, À tester et Fait" />
      <h2>Tableur et messages, ou CapJ ?</h2>
      <Tableau legende="La même tâche avec un tableur et avec CapJ" entetes={['Tâche', 'Tableur et messages', 'CapJ']} lignes={[
        ['Savoir qui fait quoi', 'Demander, ou espérer que le fichier est à jour', 'Le responsable est sur chaque ticket'],
        ['Savoir si la date tient', 'Refaire le calcul à la main', 'Courbe d\'avancement et alerte'],
        ['Retrouver une décision', 'Chercher dans les e-mails', 'Journal des décisions, avec recherche'],
        ['Travailler à plusieurs', 'Plusieurs versions du fichier', 'Un seul tableau, à jour en direct'],
      ]} />
      <h2>Combien cela coûte : un exemple</h2>
      <p>Une équipe de 12 personnes prend l'offre Équipe : 19 € HT par mois pour tout le monde, soit moins de 1,60 € HT par personne. Le prix ne change pas quand un treizième membre arrive, car il est fixé par équipe. Jusqu'à 5 membres et 3 projets actifs, CapJ est gratuit, sans limite de durée. Tout est sur la page <Link href="/tarifs">Tarifs</Link>.</p>
      <h2>Quand CapJ n'est pas le bon outil</h2>
      <ul>
        <li>Vous avez besoin d'un diagramme de Gantt avec des dépendances entre les tâches.</li>
        <li>Vous devez saisir des temps passés pour facturer vos clients à l'heure.</li>
        <li>Vous voulez des circuits de validation sur mesure.</li>
      </ul>
      <Questions liste={[
        ['Combien de temps faut-il pour démarrer ?', 'Une dizaine de minutes : vous créez un compte, choisissez un modèle de projet (logiciel, lancement, événement, marketing ou vierge), fixez la date et collez votre liste de tâches.'],
        ['Peut-on inviter des freelances ou des clients ?', 'Oui, par e-mail, comme collaborateurs. Ils comptent dans le nombre de membres de votre offre.'],
        ['Où sont hébergées les données ?', <>L'hébergeur est Hostinger International Ltd, société établie à Chypre. Le détail est dans la <Link href="/confidentialite">politique de confidentialité</Link>.</>],
        ['Peut-on récupérer ses données ?', 'Oui. Un administrateur peut exporter à tout moment toutes les données de son organisation.'],
      ]} />
    </PageContenu>
  );
}

export function TableauKanban() {
  return (
    <PageContenu path="/tableau-kanban-en-ligne" titre="Un tableau Kanban en ligne qui n'oublie pas la date"
      intro="Des colonnes, des cartes que l'on glisse, et le nombre de jours qui restent. Le tableau CapJ est en français et gratuit jusqu'à 5 membres."
      actions={<><Commencer /><Link href="/logiciel-gestion-projet" className="v-btn v-btn-contour">Découvrir le logiciel</Link></>}
      voirAussi={['/logiciel-gestion-projet', '/gestion-projet-claude', '/kpi-gestion-de-projet', '/retard-projet', '/tarifs']}>
      <h2>Qu'est-ce qu'un tableau Kanban ?</h2>
      <p>Un tableau Kanban montre le travail sous forme de cartes rangées dans des colonnes, une par étape. Une carte avance de gauche à droite, de « À faire » à « Fait ». D'un coup d'œil, chacun voit ce qui est en cours, ce qui attend et ce qui bloque.</p>
      <p>La méthode repose sur une règle simple : limiter le nombre de tâches commencées en même temps. Finir une tâche fait avancer le projet, en commencer une de plus le ralentit souvent.</p>
      <img className="g-capture" src="/vitrine/colonnes.webp" width="1200" height="389" loading="lazy" alt="Les colonnes du tableau CapJ : réserve, à faire, en cours, à tester, fait" />
      <h2>Ce que contient le tableau CapJ</h2>
      <ul>
        <li><b>Vos colonnes :</b> « À faire », « En cours », « À tester » et « Fait » au départ, puis celles de votre projet.</li>
        <li><b>Des limites « en cours » :</b> par personne et par colonne. Au-delà, une alerte s'affiche, sans jamais bloquer.</li>
        <li><b>Une réserve :</b> les idées sans date y attendent leur tour, hors du tableau.</li>
        <li><b>Le direct :</b> quand un collègue déplace une carte, vous la voyez bouger.</li>
        <li><b>L'historique :</b> chaque ticket garde ses changements, ses commentaires et ses pièces jointes.</li>
        <li><b>Le clavier :</b> une carte se déplace aussi sans souris.</li>
      </ul>
      <h2>Un exemple : refaire un site en six semaines</h2>
      <p>L'équipe compte trois personnes et colle une liste de 29 tâches. Elle fixe la date et donne un responsable à chaque ticket.</p>
      <Tableau legende="Le tableau après trois semaines (données d'exemple)" entetes={['Colonne', 'Tickets', 'Ce que cela dit']} lignes={[
        ['À faire', '8', 'Ce qui n\'est pas commencé'],
        ['En cours', '5', 'Un peu moins de deux par personne : c\'est tenable'],
        ['À tester', '4', 'À vider avant de commencer autre chose'],
        ['Fait', '12', '12 sur 29, soit 41 %, pour la moitié du temps écoulé : l\'équipe doit réagir'],
      ]} />
      <p>Un Kanban classique s'arrête aux colonnes. C'est la dernière ligne qui manque : le tableau paraît sain, et pourtant la date ne tient pas. CapJ affiche donc le compte à rebours et la courbe d'avancement à côté du tableau. Si vous êtes dans ce cas, lisez <Link href="/retard-projet">que faire quand un projet prend du retard</Link>.</p>
      <Questions liste={[
        ['Le tableau Kanban est-il vraiment gratuit ?', 'Oui, jusqu\'à 5 membres et 3 projets actifs, sans carte bancaire et sans limite de durée.'],
        ['Quelle différence entre Kanban et Scrum ?', 'Scrum découpe le travail en périodes fixes, les sprints, avec des rôles et des réunions définis. Kanban fait avancer les tâches en continu. CapJ suit la logique Kanban et y ajoute des étapes datées, les caps.'],
        ['Combien de colonnes faut-il ?', 'Quatre suffisent à la plupart des équipes. Ajoutez une colonne seulement si une étape attend vraiment quelqu\'un d\'autre, par exemple une validation du client.'],
        ['Peut-on importer une liste existante ?', 'Oui. Copiez les lignes de votre tableur ou de vos notes et collez-les dans la fenêtre de création : chaque ligne devient un ticket.'],
      ]} />
    </PageContenu>
  );
}

export function GestionProjetClaude() {
  return (
    <PageContenu path="/gestion-projet-claude" titre="Gérez votre projet en parlant à Claude"
      intro="CapJ se connecte à Claude, l'assistant d'Anthropic, par un connecteur MCP. Vous demandez, les tickets se créent et avancent sur votre tableau."
      actions={<><Commencer /><Link href="/#claude" className="v-btn v-btn-contour">Voir la démonstration</Link></>}
      voirAussi={['/tableau-kanban-en-ligne', '/logiciel-gestion-projet', '/journal-des-decisions', '/tarifs']}>
      <h2>Qu'est-ce qu'un connecteur MCP ?</h2>
      <p>MCP (Model Context Protocol) est un protocole ouvert qui permet à un assistant comme Claude d'utiliser une application avec votre accord. Le connecteur de CapJ donne à Claude des outils précis : lire vos projets, chercher des tickets, en créer, les modifier, les commenter ou les supprimer.</p>
      <h2>Trois demandes à essayer</h2>
      <ul>
        <li>« Voici mes notes de réunion. Crée un ticket par action et assigne-les. »</li>
        <li>« Passe la maquette de la page d'accueil en À tester. »</li>
        <li>« Où en est le projet Lancement du site ? Qu'est-ce qui n'a pas de responsable ? »</li>
      </ul>
      <h2>L'installer en trois étapes</h2>
      <ol>
        <li>Dans Claude, ouvrez les paramètres, puis « Connecteurs », et ajoutez un connecteur personnalisé.</li>
        <li>Collez l'adresse du connecteur CapJ, ci-dessous.</li>
        <li>Connectez-vous avec votre compte CapJ et autorisez l'accès.</li>
      </ol>
      <ACopier quoi="Adresse du connecteur" texte="https://capj.fr/mcp" />
      <p>Avec Claude Code, une commande suffit :</p>
      <ACopier quoi="Commande" texte="claude mcp add --transport http capj https://capj.fr/mcp" />
      <h2>Ce que Claude peut faire, et ce que vous gardez en main</h2>
      <Tableau legende="Les droits du connecteur CapJ" entetes={['Action', 'Avec Claude']} lignes={[
        ['Lire les projets, colonnes, étapes et tickets', 'Oui, ceux auxquels vous avez accès'],
        ['Créer des tickets', 'Oui, jusqu\'à 50 à la fois'],
        ['Modifier, déplacer, assigner, commenter', 'Oui, avec vos droits'],
        ['Supprimer un ticket', 'Oui, si vous en avez le droit'],
        ['Couper l\'accès', 'À tout moment, dans « Mon profil »'],
      ]} />
      <p>Claude agit en votre nom : l'historique d'un ticket et les notifications fonctionnent comme si vous aviez fait le changement vous-même.</p>
      <Questions liste={[
        ['Faut-il un abonnement payant à Claude ?', 'Non. L\'offre gratuite de Claude suffit, avec un seul connecteur personnalisé. Dans une offre Team ou Enterprise, un propriétaire doit d\'abord ajouter le connecteur pour l\'organisation.'],
        ['Le connecteur est-il compris dans CapJ ?', 'Oui, dans toutes les offres, y compris l\'offre Gratuit.'],
        ['Mes données sont-elles transmises à Anthropic ?', 'Les contenus que Claude lit pour vous répondre sont transmis à Anthropic, son éditeur. Tant que vous ne connectez pas Claude, rien ne lui est envoyé.'],
        ['Le connecteur fonctionne-t-il avec ChatGPT ?', 'Oui, à la même adresse, depuis ChatGPT sur le web. Pour modifier des tickets, OpenAI demande une offre Business, Enterprise ou Edu ; avec ChatGPT Pro, l\'accès est limité à la lecture.'],
        ['Toute l\'équipe doit-elle utiliser Claude ?', 'Non. Chacun connecte son propre compte s\'il le souhaite. Les autres voient simplement le tableau bouger.'],
      ]} />
    </PageContenu>
  );
}

export function Tarifs() {
  return (
    <PageContenu path="/tarifs" titre="Tarifs : un prix par équipe, pas par personne"
      intro="Gratuit jusqu'à 5 membres, puis un forfait mensuel pour toute l'équipe. Sans engagement."
      actions={<><Commencer /><a href={CONTACT} className="v-btn v-btn-contour">Nous contacter</a></>}
      voirAussi={['/logiciel-gestion-projet', '/tableau-kanban-en-ligne', '/gestion-projet-claude', '/a-propos']}>
      <h2>Comparer les quatre offres</h2>
      <Tableau legende="Offres CapJ, prix hors taxes par organisation" entetes={['Offre', 'Par mois', 'Par an', 'Membres', 'Projets']} lignes={OFFRES.map((o) => [
        o.nom, `${o.prix} €`, o.annuel ? `${o.annuel} €` : 'Gratuit', o.membres, o.projets,
      ])} />
      <h2>Quelle offre pour votre équipe ?</h2>
      <ul>
        <li><b>4 personnes, un ou deux projets :</b> Gratuit, 0 €.</li>
        <li><b>12 personnes, 6 projets :</b> Équipe, 19 € HT par mois, soit moins de 1,60 € HT par personne.</li>
        <li><b>25 personnes, une quinzaine de projets :</b> Structure, 29 € HT par mois, soit 1,16 € HT par personne.</li>
        <li><b>Plus de 30 personnes :</b> Illimité, 59 € HT par mois, quel que soit l'effectif.</li>
      </ul>
      <h2>Prix par équipe ou prix par personne ?</h2>
      <p>Beaucoup d'outils facturent chaque utilisateur : la facture grandit à chaque arrivée. Avec CapJ, <b>une équipe de 15 personnes paie 19 € HT par mois</b>, au moins trois fois moins qu'avec Trello Standard et cinq fois moins qu'avec monday Basique.</p>
      <Tableau compact legende="Prix par mois pour toute l'équipe" entetes={['Équipe', 'CapJ', ...PAR_UTILISATEUR.map((c) => c.nom)]} lignes={EFFECTIFS.map((e) => [
        `${e.personnes} personnes`, <b>{OFFRES.find((o) => o.nom === e.offre)!.prix} € ({e.offre})</b>, ...PAR_UTILISATEUR.map((c) => `${e.personnes * c.prix} $`),
      ])} />
      <p className="g-note">CapJ : prix hors taxes, paiement mensuel sans engagement. {PAR_UTILISATEUR.map((c, i) => <Fragment key={c.nom}>{i > 0 && ' ; '}<a href={c.source} target="_blank" rel="noopener noreferrer">{c.nom}</a> : {c.prix} $ par utilisateur et par mois</Fragment>)}, tous deux avec paiement annuel. Prix publics en dollars, relevés le {RELEVE_LE}. Les fonctions diffèrent d'un outil à l'autre.</p>
      <p>Jusqu'à 10 personnes, regardez aussi les offres gratuites : celle de CapJ va jusqu'à 5 membres, celle de Trello jusqu'à 10 collaborateurs.</p>
      <h2>Ce qui est compris</h2>
      <p>Toutes les offres donnent accès au tableau, au compte à rebours, à la courbe d'avancement, au journal des décisions, aux pièces jointes et au <Link href="/gestion-projet-claude">connecteur pour Claude</Link> et ChatGPT. Seuls le nombre de membres et le nombre de projets actifs changent.</p>
      <Questions liste={[
        ['Y a-t-il un engagement ?', 'Non en paiement mensuel : vous résiliez en un clic, sans frais, et l\'abonnement reste actif jusqu\'à la fin du mois payé.'],
        ['Comment fonctionne le paiement annuel ?', 'Vous payez 10 mois pour 12, d\'avance. L\'année en cours n\'est pas remboursable. L\'abonnement se renouvelle automatiquement, et nous vous prévenons par e-mail 45 jours avant.'],
        ['Que se passe-t-il si nous résilions ?', 'Votre organisation revient sur l\'offre Gratuit et rien n\'est supprimé. Au-delà de 5 membres et 3 projets actifs, vous ne pouvez simplement plus en ajouter.'],
        ['Les prix sont-ils hors taxes ?', <>Oui, la TVA applicable s'y ajoute. Les conditions complètes sont dans les <Link href="/cgu">CGU</Link>.</>],
      ]} />
    </PageContenu>
  );
}

export function APropos() {
  return (
    <PageContenu path="/a-propos" titre="À propos de CapJ"
      intro="CapJ est un outil français de gestion de projet qui met la date de livraison au premier plan."
      voirAussi={['/logiciel-gestion-projet', '/tarifs', '/gestion-projet-claude']}>
      <h2>Pourquoi la date d'abord</h2>
      <p>Un projet se juge à une question : a-t-il été livré à la date promise ? CapJ affiche donc cette date en permanence, compte les jours qui restent et prévient quand le rythme ne suffit plus. L'équipe réagit tant qu'il est encore temps, sans passer deux semaines à paramétrer un outil.</p>
      <h2>Ce que fait CapJ</h2>
      <p>CapJ réunit un <Link href="/tableau-kanban-en-ligne">tableau de tickets</Link>, un compte à rebours, une courbe d'avancement et un journal des décisions. Il se connecte aussi à <Link href="/gestion-projet-claude">Claude</Link>. Il ne remplace ni un logiciel de facturation, ni un suivi des temps, ni un diagramme de Gantt.</p>
      <h2>Un prix public</h2>
      <p>Les <Link href="/tarifs">tarifs</Link> sont affichés avant l'inscription : gratuit jusqu'à 5 membres, puis un forfait par équipe, sans engagement en paiement mensuel.</p>
      <h2>Qui édite CapJ</h2>
      <p>CapJ est édité par <a href="https://tala-solution.com" rel="noopener">TALA</a>, société française installée à Cournonterral, près de Montpellier. Ses coordonnées complètes sont dans les <Link href="/mentions-legales">mentions légales</Link>.</p>
      <h2>Nous joindre</h2>
      <p>Une question, une idée, un projet à lancer avec de l'aide ? Écrivez à <a href={CONTACT}>contact@tala-solution.com</a>.</p>
      <p><Link href="/inscription" className="v-btn v-btn-violet">Commencer gratuitement<Arrow /></Link></p>
    </PageContenu>
  );
}
