// Guides et outils gratuits, utilisables sans compte. Les dates et totaux affichés sont calculés (jours.ts), pas recopiés.
// Les modèles Excel (web/public/modeles) sont générés par scripts/modeles-excel.py.
import { useState } from 'react';
import { compter, dateLongue, dateMoyenne, dateValide, decaler, retroplanning } from '../../jours';
import { Link } from '../../router';
import { Arrow } from '../../ui';
import { frenchHolidays, plural } from '../../util';
import { ACopier, Commencer, PageContenu, Questions, Tableau } from './Cadre';

const ANNEE = 2027;
const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const parMois = MOIS.map((nom, i) => {
  const mm = String(i + 1).padStart(2, '0');
  const dernier = new Date(Date.UTC(ANNEE, i + 1, 0)).toISOString().slice(0, 10);
  return { nom, ...compter(`${ANNEE}-${mm}-01`, dernier) };
});
const annee = compter(`${ANNEE}-01-01`, `${ANNEE}-12-31`);
const NOMS_FERIES = ['Jour de l\'an', 'Lundi de Pâques', 'Fête du Travail', 'Victoire de 1945', 'Ascension', 'Lundi de Pentecôte', 'Fête nationale', 'Assomption', 'Toussaint', 'Armistice de 1918', 'Noël'];
const jf = [...frenchHolidays(ANNEE)];
// frenchHolidays donne : 1er janvier, Pâques, 1er mai, 8 mai, Ascension, Pentecôte, 14 juillet, 15 août, 1er et 11 novembre, 25 décembre.
const feries = jf.map((d, i) => ({ d, nom: NOMS_FERIES[i] })).sort((a, b) => a.d.localeCompare(b.d));

function Calculateur() {
  const [debut, setDebut] = useState('2027-01-04');
  const [fin, setFin] = useState('2027-03-15');
  const [depart, setDepart] = useState('2027-01-04');
  const [nombre, setNombre] = useState('30');
  const periode = dateValide(debut) && dateValide(fin) && debut <= fin ? compter(debut, fin) : null;
  const n = Number(nombre);
  const arrivee = dateValide(depart) && Number.isInteger(n) && n >= 1 && n <= 2000 ? decaler(depart, n) : null;
  return (
    <div className="g-outil">
      <section>
        <h2>Entre deux dates</h2>
        <div className="g-champs">
          <label>Du<input type="date" value={debut} onChange={(e) => setDebut(e.target.value)} /></label>
          <label>Au (inclus)<input type="date" value={fin} onChange={(e) => setFin(e.target.value)} /></label>
        </div>
        <p className="g-resultat" aria-live="polite">
          {periode ? <><b>{plural(periode.ouvres, 'jour')} {periode.ouvres > 1 ? 'ouvrés' : 'ouvré'}</b><span>{plural(periode.ouvrables, 'jour')} {periode.ouvrables > 1 ? 'ouvrables' : 'ouvrable'}, {plural(periode.total, 'jour')} au total, dont {plural(periode.feries, 'jour')} {periode.feries > 1 ? 'fériés' : 'férié'} en semaine</span></>
            : <span>Choisissez deux dates, la première avant la seconde.</span>}
        </p>
      </section>
      <section>
        <h2>Ajouter des jours ouvrés</h2>
        <div className="g-champs">
          <label>À partir du<input type="date" value={depart} onChange={(e) => setDepart(e.target.value)} /></label>
          <label>Jours ouvrés<input type="number" min={1} max={2000} value={nombre} onChange={(e) => setNombre(e.target.value)} /></label>
        </div>
        <p className="g-resultat" aria-live="polite">
          {arrivee ? <><b>{dateLongue(arrivee)}</b><span>Le jour de départ n'est pas compté.</span></> : <span>Indiquez une date et un nombre de jours entre 1 et 2 000.</span>}
        </p>
      </section>
    </div>
  );
}

export function CalculJoursOuvres() {
  return (
    <PageContenu path="/calcul-jours-ouvres" titre="Calcul des jours ouvrés entre deux dates"
      intro="Combien de jours reste-t-il vraiment pour travailler ? Le calcul retire les week-ends et les jours fériés français. Gratuit et sans compte."
      voirAussi={['/retroplanning', '/kpi-gestion-de-projet', '/retard-projet', '/logiciel-gestion-projet-pme']}>
      <Calculateur />
      <h2>Jours ouvrés, ouvrables, calendaires : la différence</h2>
      <ul>
        <li><b>Jours calendaires :</b> tous les jours, week-ends et jours fériés compris.</li>
        <li><b>Jours ouvrables :</b> du lundi au samedi, hors jours fériés chômés.</li>
        <li><b>Jours ouvrés :</b> les jours réellement travaillés, en général du lundi au vendredi, hors jours fériés chômés.</li>
      </ul>
      <p>Une semaine sans jour férié compte donc 7 jours calendaires, 6 jours ouvrables et 5 jours ouvrés. Pour un délai de projet, comptez en jours ouvrés : ce sont les seuls où l'équipe avance.</p>
      <h2>Nombre de jours ouvrés par mois en {ANNEE}</h2>
      <p>L'année {ANNEE} compte {annee.ouvres} jours ouvrés et {annee.ouvrables} jours ouvrables.</p>
      <Tableau legende={`Jours ouvrés et ouvrables en ${ANNEE}, France métropolitaine`} entetes={['Mois', 'Jours ouvrés', 'Jours ouvrables']}
        lignes={parMois.map((m) => [m.nom, m.ouvres, m.ouvrables])} />
      <h2>Les jours fériés pris en compte en {ANNEE}</h2>
      <Tableau legende={`Jours fériés ${ANNEE}`} entetes={['Jour férié', 'Date']} lignes={feries.map((f) => [f.nom, dateLongue(f.d)])} />
      <p>L'Alsace et la Moselle ont deux jours fériés de plus, le Vendredi saint et le 26 décembre. Ils ne sont pas retirés ici.</p>
      <h2>Faire le calcul dans Excel</h2>
      <p>Mettez vos jours fériés dans une plage, par exemple H1:H11, puis utilisez ces deux formules : la première compte les jours ouvrés, la seconde donne la date atteinte après 30 jours ouvrés.</p>
      <ACopier quoi="Formules" texte={'=NB.JOURS.OUVRES(A1;B1;H1:H11)\n=SERIE.JOUR.OUVRE(A1;30;H1:H11)'} />
      <Questions liste={[
        ['Le premier et le dernier jour sont-ils comptés ?', 'Oui, dans le calcul entre deux dates. En revanche, quand vous ajoutez des jours ouvrés, le jour de départ n\'est pas compté, comme dans Excel.'],
        ['Le lundi de Pentecôte est-il un jour ouvré ?', 'C\'est un jour férié, donc il est retiré ici. Certaines entreprises le travaillent au titre de la journée de solidarité : ajoutez alors un jour au résultat.'],
        ['Et les congés de l\'équipe ?', 'Ils ne sont pas connus du calculateur. Retirez-les à la main, surtout en mai, en août et fin décembre.'],
        ['CapJ fait-il ce calcul tout seul ?', <>Oui. Vous fixez la date du projet, et CapJ affiche les jours et les jours ouvrés restants à côté du <Link href="/tableau-kanban-en-ligne">tableau</Link>.</>],
      ]} />
    </PageContenu>
  );
}

const CIBLE = '2027-03-15';
const ETAPES = retroplanning(CIBLE, [
  { nom: 'Cadrage et arborescence', jours: 3 }, { nom: 'Maquettes', jours: 8 }, { nom: 'Rédaction des textes', jours: 7 },
  { nom: 'Développement', jours: 15 }, { nom: 'Tests et corrections', jours: 5 }, { nom: 'Marge', jours: 4 }, { nom: 'Mise en ligne', jours: 1 },
]);
const totalEtapes = ETAPES.reduce((a, e) => a + e.jours, 0);

export function Retroplanning() {
  return (
    <PageContenu path="/retroplanning" titre="Rétroplanning : la méthode et un modèle Excel gratuit"
      intro="Un rétroplanning part de la date de livraison et remonte jusqu'à aujourd'hui. Il répond à une question : quand faut-il commencer ?"
      actions={<><a href="/modeles/retroplanning.xlsx" download className="v-btn v-btn-violet">Télécharger le modèle Excel<Arrow /></a><Commencer2 /></>}
      voirAussi={['/calcul-jours-ouvres', '/journal-des-decisions', '/retard-projet', '/tableau-kanban-en-ligne', '/logiciel-gestion-projet-pme']}>
      <h2>Faire un rétroplanning en cinq étapes</h2>
      <ol>
        <li><b>Fixez la date qui ne bouge pas.</b> Un salon, une ouverture, une date promise au client.</li>
        <li><b>Listez les grandes étapes.</b> Entre cinq et dix. Au-delà, vous décrivez des tâches, pas des étapes.</li>
        <li><b>Estimez chaque durée en jours ouvrés.</b> Demandez à la personne qui fera le travail.</li>
        <li><b>Ajoutez une marge.</b> Dix pour cent de la durée totale est un point de départ. Placez-la avant la livraison, visible, et non cachée dans chaque étape.</li>
        <li><b>Remontez le temps.</b> La dernière étape finit à la date cible, la précédente finit la veille ouvrée, et ainsi de suite.</li>
      </ol>
      <h2>Un exemple : un site à mettre en ligne le 15 mars 2027</h2>
      <Tableau legende="Rétroplanning calculé en jours ouvrés, jours fériés exclus" entetes={['Étape', 'Durée', 'Début au plus tard', 'Fin au plus tard']}
        lignes={ETAPES.map((e) => [e.nom, plural(e.jours, 'jour'), dateMoyenne(e.debut), dateMoyenne(e.fin)])} />
      <p>Les étapes totalisent {totalEtapes} jours ouvrés. Le projet doit donc commencer au plus tard le {dateLongue(ETAPES[0].debut)}. Si cette date est déjà passée, il faut réduire le périmètre ou mener des étapes en parallèle, par exemple les textes pendant les maquettes.</p>
      <h2>Le modèle Excel</h2>
      <p>Saisissez la date de livraison et la durée de chaque étape : les dates de début et de fin se calculent seules. Les jours fériés français de 2026 à 2028 sont déjà dans la deuxième feuille, et vous pouvez y ajouter vos fermetures.</p>
      <p><a href="/modeles/retroplanning.xlsx" download>Télécharger le modèle de rétroplanning (.xlsx)</a></p>
      <h2>Trois erreurs fréquentes</h2>
      <ul>
        <li><b>Compter en jours calendaires.</b> Six semaines font 42 jours, mais 30 jours de travail au mieux. Notre <Link href="/calcul-jours-ouvres">calculateur de jours ouvrés</Link> évite l'erreur.</li>
        <li><b>Oublier les validations.</b> Une maquette qui attend une réponse pendant une semaine, c'est une étape.</li>
        <li><b>Ne plus y toucher.</b> Un rétroplanning se relit chaque semaine, avec ce qui est vraiment fait.</li>
      </ul>
      <Questions liste={[
        ['Quelle différence entre planning et rétroplanning ?', 'Un planning part d\'aujourd\'hui et donne une date de fin. Un rétroplanning part de la date de fin et donne la date à laquelle il faut commencer.'],
        ['Faut-il un diagramme de Gantt ?', 'Il est utile quand beaucoup de tâches dépendent les unes des autres. Pour une petite équipe et moins de dix étapes, un tableau de dates se lit plus vite et se corrige plus facilement.'],
        ['Comment suivre le rétroplanning ensuite ?', <>Créez une étape datée par ligne, puis rattachez-y les tâches. Dans CapJ, ces étapes s'appellent des caps, et le <Link href="/tableau-kanban-en-ligne">tableau</Link> montre ce qu'il reste à faire dans chacune.</>],
      ]} />
    </PageContenu>
  );
}
const Commencer2 = () => <Link href="/inscription" className="v-btn v-btn-contour">Suivre mon projet dans CapJ</Link>;

export function JournalDecisions() {
  return (
    <PageContenu path="/journal-des-decisions" titre="Journal des décisions : quoi noter, et un modèle Excel gratuit"
      intro="« Pourquoi avait-on choisi ça ? » Un journal des décisions répond en une ligne, même six mois plus tard."
      actions={<><a href="/modeles/journal-des-decisions.xlsx" download className="v-btn v-btn-violet">Télécharger le modèle Excel<Arrow /></a><Link href="/inscription" className="v-btn v-btn-contour">Tenir le journal dans CapJ</Link></>}
      voirAussi={['/retroplanning', '/retard-projet', '/gestion-projet-claude', '/logiciel-gestion-projet-pme']}>
      <h2>Les cinq informations à noter</h2>
      <Tableau legende="Une ligne par décision" entetes={['Information', 'Pourquoi']} lignes={[
        ['La date', 'Pour savoir quelle décision remplace l\'autre'],
        ['La décision', 'Une phrase, au présent : « Le blog sort du périmètre »'],
        ['La raison', 'Ce que l\'on oublie en premier, et qui évite de rouvrir le débat'],
        ['Le décideur', 'Une seule personne, même si l\'équipe a donné son avis'],
        ['La conséquence', 'Ce qui change : une tâche en moins, une date, un budget'],
      ]} />
      <h2>Un exemple rempli</h2>
      <Tableau legende="Journal d'un projet de site (données d'exemple)" entetes={['Date', 'Décision', 'Raison', 'Décideur', 'Conséquence']} lignes={[
        ['12 janvier', 'Le blog attendra la deuxième version', 'Aucun article prêt avant mars', 'Camille', '6 tickets passent en réserve'],
        ['19 janvier', 'Paiement par carte seulement', 'Le virement concerne moins de 5 % des commandes', 'Malik', 'Développement réduit de 3 jours'],
        ['2 février', 'Mise en ligne un lundi', 'Toute l\'équipe est présente le lendemain', 'Camille', 'Date fixée au 15 mars'],
      ]} />
      <h2>Quand écrire une ligne</h2>
      <ul>
        <li>La décision change la date, le budget ou ce qui sera livré.</li>
        <li>Quelqu'un d'absent pourrait la remettre en question.</li>
        <li>Vous avez écarté une solution sérieuse, et il faudra expliquer pourquoi.</li>
      </ul>
      <p>Le reste n'a pas sa place dans le journal. Dix lignes utiles valent mieux que cent que personne ne relit.</p>
      <h2>Le modèle Excel</h2>
      <p>Le fichier contient les cinq colonnes, un statut (en vigueur, remplacée, à revoir), des filtres et trois lignes d'exemple à effacer.</p>
      <p><a href="/modeles/journal-des-decisions.xlsx" download>Télécharger le modèle de journal des décisions (.xlsx)</a></p>
      <Questions liste={[
        ['Quelle différence avec un compte rendu de réunion ?', 'Le compte rendu raconte une réunion. Le journal, ou relevé de décisions, réunit toutes les décisions du projet au même endroit, quelle que soit la réunion, l\'appel ou l\'e-mail d\'où elles viennent.'],
        ['Qui doit tenir le journal ?', 'La personne qui décide, ou celle qui anime le projet. L\'important est d\'écrire la ligne le jour même.'],
        ['Que faire quand une décision change ?', 'Ne modifiez pas l\'ancienne ligne. Ajoutez-en une nouvelle et notez que la première est remplacée.'],
        ['Peut-on le tenir dans CapJ ?', 'Oui. Chaque projet a son journal, avec la raison, le décideur, la date et une recherche. Vous pouvez aussi désigner un décideur par domaine.'],
      ]} />
    </PageContenu>
  );
}

const EMAIL = `Objet : Projet [nom] : nouvelle date proposée

Bonjour [prénom],

Le projet [nom] ne sera pas prêt le [date prévue].

La raison : [une phrase, factuelle].

Je vous propose deux solutions :
1. Livrer le [date prévue] sans [élément], qui suivrait le [date].
2. Tout livrer le [nouvelle date].

Je recommande la solution [1 ou 2], car [raison].
Pouvez-vous me dire laquelle vous convient avant le [date] ?

Je vous enverrai un point d'avancement chaque [jour] jusqu'à la livraison.

Cordialement,
[signature]`;

export function RetardProjet() {
  return (
    <PageContenu path="/retard-projet" titre="Projet en retard : que faire, et comment prévenir le client"
      intro="Un retard se rattrape rarement tout seul. Mesurez-le, choisissez une solution, puis prévenez : dans cet ordre, et dans la même journée si possible."
      voirAussi={['/kpi-gestion-de-projet', '/retroplanning', '/calcul-jours-ouvres', '/journal-des-decisions', '/tableau-kanban-en-ligne']}>
      <h2>1. Mesurer le retard</h2>
      <p>Comptez ce qui reste, regardez votre rythme réel, et déduisez-en la date probable.</p>
      <Tableau legende="Exemple de calcul" entetes={['Donnée', 'Valeur']} lignes={[
        ['Tâches restantes', '24'],
        ['Tâches finies ces 10 derniers jours ouvrés', '15, soit 1,5 par jour'],
        ['Jours nécessaires', '24 ÷ 1,5 = 16 jours ouvrés'],
        ['Jours ouvrés avant la date', '12'],
        ['Retard prévu', '16 − 12 = 4 jours ouvrés'],
      ]} />
      <p>Prenez le rythme constaté, pas celui que vous espérez. Pour les jours restants, utilisez le <Link href="/calcul-jours-ouvres">calcul des jours ouvrés</Link>.</p>
      <h2>2. Choisir entre quatre solutions</h2>
      <Tableau legende="Les quatre façons de répondre à un retard" entetes={['Solution', 'Quand la choisir', 'Le risque']} lignes={[
        ['Livrer moins', 'La date compte plus que le contenu. Ici, reporter 6 tâches suffit (4 jours × 1,5).', 'Le client découvre ce qui manque : dites-le avant'],
        ['Livrer plus tard', 'Tout est nécessaire et la date peut bouger.', 'Un deuxième report coûte bien plus cher que le premier'],
        ['Avancer en parallèle', 'Des tâches s\'attendent sans raison.', 'Des reprises si les choix changent'],
        ['Ajouter quelqu\'un', 'Le travail est facile à séparer et il reste du temps.', 'Former la personne ralentit d\'abord l\'équipe'],
      ]} />
      <p>Dans la plupart des petites équipes, livrer moins est la meilleure option : c'est la seule qui ne dépend ni d'une embauche, ni d'heures supplémentaires. Notez votre choix et sa raison dans le <Link href="/journal-des-decisions">journal des décisions</Link>.</p>
      <h2>3. Prévenir : l'e-mail type</h2>
      <p>Un bon message annonce le retard dans la première phrase, propose une solution et demande une réponse à une date précise. Avant de l'envoyer, vérifiez si votre contrat prévoit des pénalités ou un délai d'information.</p>
      <ACopier quoi="E-mail type" texte={EMAIL} />
      <h2>4. Éviter le prochain</h2>
      <ul>
        <li>Comparez chaque semaine le reste à faire au temps restant.</li>
        <li>Limitez les tâches en cours : une tâche à moitié finie ne se livre pas.</li>
        <li>Toute demande ajoutée en cours de route a une contrepartie : une tâche en moins ou une date plus lointaine.</li>
      </ul>
      <p>Dans CapJ, la courbe d'avancement fait la comparaison chaque jour ouvré. Une alerte s'affiche quand le reste à faire dépasse le rythme idéal deux jours ouvrés de suite.</p>
      <p><Commencer /></p>
      <Questions liste={[
        ['À partir de quand faut-il prévenir le client ?', 'Dès que le calcul montre que la date ne tient plus et que vous avez une solution à proposer. Prévenir deux semaines avant laisse le choix, prévenir la veille n\'en laisse aucun.'],
        ['Faut-il s\'excuser ?', 'Une phrase suffit. Le client a surtout besoin de la nouvelle date, de ce qu\'il recevra et de ce que vous attendez de lui.'],
        ['Faut-il ajouter du monde pour rattraper ?', 'Rarement à la fin. C\'est la loi de Brooks : ajouter des personnes à un projet logiciel en retard le retarde encore, car il faut les former et se coordonner davantage.'],
      ]} />
    </PageContenu>
  );
}

export function KpiProjet() {
  return (
    <PageContenu path="/kpi-gestion-de-projet" titre="KPI de gestion de projet : six indicateurs utiles et leur calcul"
      intro="Un petit projet n'a pas besoin d'un tableau de bord de vingt chiffres. Ces six indicateurs disent s'il tiendra sa date, et pourquoi."
      voirAussi={['/retard-projet', '/calcul-jours-ouvres', '/retroplanning', '/tableau-kanban-en-ligne', '/logiciel-gestion-projet-pme']}>
      <h2>Les six indicateurs et leur formule</h2>
      <Tableau legende="Indicateurs de suivi d'un projet" entetes={['Indicateur', 'Formule', 'Ce qu\'il révèle']} lignes={[
        ['Avancement', 'Tâches finies ÷ tâches totales', 'À comparer à la part du temps écoulé'],
        ['Rythme', 'Tâches finies ÷ jours ouvrés écoulés', 'La vitesse réelle de l\'équipe'],
        ['Date de fin prévue', 'Tâches restantes ÷ rythme', 'Le retard, avant qu\'il n\'arrive'],
        ['Taux d\'ajouts', 'Tâches ajoutées ÷ tâches prévues au départ', 'Un périmètre qui gonfle sans bruit'],
        ['Travail en cours', 'Tâches commencées ÷ personnes', 'La dispersion'],
        ['Délai de réalisation', 'Moyenne des jours entre le début et la fin d\'une tâche', 'Des tâches trop grosses ou qui attendent'],
      ]} />
      <h2>Un exemple chiffré</h2>
      <p>Un projet dure 50 jours ouvrés. Trois personnes y travaillent. 34 tâches étaient prévues, 6 se sont ajoutées. Après 30 jours ouvrés, 20 tâches sont finies et 9 sont commencées. Les 20 tâches finies ont pris 90 jours ouvrés en tout, une fois les durées additionnées.</p>
      <Tableau legende="Résultats au 30e jour ouvré" entetes={['Indicateur', 'Calcul', 'Résultat']} lignes={[
        ['Avancement', '20 ÷ 40', '50 %, pour 60 % du temps écoulé'],
        ['Rythme', '20 ÷ 30', '0,67 tâche par jour ouvré'],
        ['Date de fin prévue', '20 restantes ÷ 0,67', '30 jours encore nécessaires, 20 disponibles : 10 jours de retard'],
        ['Taux d\'ajouts', '6 ÷ 34', '18 %'],
        ['Travail en cours', '9 ÷ 3', '3 tâches par personne'],
        ['Délai de réalisation', '90 ÷ 20', '4,5 jours ouvrés'],
      ]} />
      <p>L'avancement seul rassure : la moitié est faite. Le rythme montre qu'il manquera deux semaines de travail. Les ajouts en expliquent une grande partie : sans les 6 tâches ajoutées, le retard prévu tomberait à un jour. La suite se joue sur le <Link href="/retard-projet">choix d'une solution au retard</Link>.</p>
      <h2>Trois pièges à éviter</h2>
      <ul>
        <li><b>Compter des tâches de tailles très différentes.</b> Découpez celles qui dépassent trois jours, sinon le rythme ne veut rien dire.</li>
        <li><b>Accepter le « presque fini ».</b> Une tâche est faite ou ne l'est pas. Les 90 % durent souvent longtemps.</li>
        <li><b>Mesurer les personnes.</b> Ces chiffres parlent du projet. Utilisés pour comparer des collègues, ils deviennent faux très vite.</li>
      </ul>
      <h2>Par où commencer</h2>
      <p>Suivez d'abord l'avancement et la date de fin prévue, une fois par semaine. Ajoutez le travail en cours si l'équipe se disperse. CapJ affiche l'avancement et les jours ouvrés restants, trace le reste à faire face au rythme idéal et signale les limites « en cours » dépassées.</p>
      <p><Commencer /></p>
      <Questions liste={[
        ['Quelle différence entre KPI et indicateur ?', 'Un KPI est un indicateur clé : l\'un des rares chiffres sur lesquels vous agissez. Si un chiffre ne change jamais vos décisions, ce n\'est pas un KPI.'],
        ['À quelle fréquence suivre ces indicateurs ?', 'Une fois par semaine suffit pour un projet de quelques mois. Passez à deux fois par semaine dans les quinze derniers jours.'],
        ['Qu\'est-ce qu\'un burndown chart ?', 'Une courbe du reste à faire, jour après jour, comparée à une droite idéale qui atteint zéro à la date prévue. Au-dessus de la droite, le projet est en retard.'],
      ]} />
    </PageContenu>
  );
}
