// Référencement : la liste des pages publiques et ce que les moteurs de recherche en lisent.
// Une seule source pour le titre de l'onglet, la description, le plan du site (sitemap.xml), llms.txt
// et les données structurées. Les fichiers sont générés à la compilation par scripts/prerender.ts.
import { OFFRES } from './offres';

export const SITE = 'https://capj.fr';

type Groupe = 'produit' | 'outils' | 'entreprise' | 'legal';
export interface PagePublique {
  path: string;
  nom: string;          // libellé des liens (pied de page, fil d'Ariane)
  title: string;        // 60 caractères environ
  description: string;  // 155 caractères environ
  resume: string;       // une phrase pour llms.txt
  maj: string;          // dernière modification du contenu (AAAA-MM-JJ) : à changer avec le texte
  groupe: Groupe;
  guide?: boolean;      // guide ou outil : balisé comme un article, avec sa date
}

export const PAGES: PagePublique[] = [
  {
    path: '/', nom: 'Accueil', groupe: 'entreprise', maj: '2026-12-23',
    title: 'CapJ : gestion de projet simple pour livrer à l\'heure',
    description: 'CapJ met la date de livraison au centre de votre projet : compte à rebours, tableau partagé et alerte si le rythme ne suffit plus. Prêt en 10 minutes.',
    resume: 'présentation de CapJ, l\'outil de gestion de projet qui met la date de livraison au premier plan.',
  },
  {
    path: '/logiciel-gestion-projet', nom: 'Logiciel de gestion de projet', groupe: 'produit', maj: '2026-12-23',
    title: 'Logiciel de gestion de projet par date de livraison | CapJ',
    description: 'Un logiciel de gestion de projet en français qui part de la date de livraison : compte à rebours, tableau, alerte de retard. Gratuit jusqu\'à 3 membres.',
    resume: 'comment CapJ organise un projet autour de sa date de livraison, ce qu\'il prend en charge, comparaison avec un tableur et cas où il ne convient pas.',
  },
  {
    path: '/tableau-kanban-en-ligne', nom: 'Tableau Kanban en ligne', groupe: 'produit', maj: '2026-12-23',
    title: 'Tableau Kanban en ligne, gratuit et en français | CapJ',
    description: 'Créez un tableau Kanban en ligne avec une date à tenir : colonnes, limites « en cours », réserve et temps réel. Gratuit jusqu\'à 3 membres, sans carte.',
    resume: 'le tableau Kanban de CapJ, ses colonnes, ses limites « en cours » et un exemple.',
  },
  {
    path: '/gestion-projet-claude', nom: 'Gérer ses projets avec Claude', groupe: 'produit', maj: '2026-12-23',
    title: 'Gestion de projet avec Claude : connecteur MCP | CapJ',
    description: 'Créez, déplacez et retrouvez vos tickets depuis une conversation avec Claude, grâce au connecteur MCP de CapJ. Installation en trois étapes et exemples.',
    resume: 'le connecteur MCP de CapJ (https://capj.fr/mcp) : installation, exemples de demandes, droits et données.',
  },
  {
    path: '/alternative-trello', nom: 'Alternative à Trello', groupe: 'produit', maj: '2026-12-27',
    title: 'Alternative à Trello en français, au prix par équipe | CapJ',
    description: 'CapJ ou Trello ? Prix, limites des offres gratuites et suivi de la date de livraison comparés, avec les cas où Trello reste le meilleur choix.',
    resume: 'comparaison datée de CapJ et de Trello (prix, limites, fonctions), cas où garder Trello et méthode pour reprendre ses cartes.',
  },
  {
    path: '/tarifs', nom: 'Tarifs', groupe: 'produit', maj: '2026-12-23',
    title: 'Tarifs CapJ : gratuit, puis un prix par équipe dès 29 €',
    description: 'Gratuit jusqu\'à 3 membres, puis 29 ou 79 € HT par mois pour toute l\'équipe. Sans engagement, 2 mois offerts en annuel. Le détail des trois offres.',
    resume: 'les trois offres (Gratuit, Équipe, Illimité), leurs limites, la comparaison avec un prix par utilisateur et les conditions de résiliation.',
  },
  {
    path: '/calcul-jours-ouvres', nom: 'Calcul des jours ouvrés', groupe: 'outils', maj: '2026-12-23', guide: true,
    title: 'Calcul des jours ouvrés entre deux dates (2027)',
    description: 'Calculateur gratuit de jours ouvrés et ouvrables entre deux dates, jours fériés français exclus. Avec le nombre de jours ouvrés par mois en 2027.',
    resume: 'calculateur gratuit de jours ouvrés et ouvrables, jours fériés français, nombre de jours par mois en 2027.',
  },
  {
    path: '/retroplanning', nom: 'Rétroplanning : modèle Excel', groupe: 'outils', maj: '2026-12-23', guide: true,
    title: 'Rétroplanning : modèle Excel gratuit et méthode',
    description: 'Partez de la date de livraison et remontez : méthode en cinq étapes, exemple daté et modèle Excel gratuit qui calcule les dates en jours ouvrés.',
    resume: 'méthode, exemple daté et modèle Excel gratuit de rétroplanning en jours ouvrés.',
  },
  {
    path: '/journal-des-decisions', nom: 'Journal des décisions : modèle', groupe: 'outils', maj: '2026-12-23', guide: true,
    title: 'Journal des décisions de projet : modèle Excel gratuit',
    description: 'Modèle Excel gratuit de journal des décisions : les cinq informations à noter, un exemple rempli et la différence avec un compte rendu de réunion.',
    resume: 'ce qu\'il faut noter, exemple rempli et modèle Excel gratuit de journal (ou relevé) des décisions.',
  },
  {
    path: '/retard-projet', nom: 'Projet en retard : que faire ?', groupe: 'outils', maj: '2026-12-23', guide: true,
    title: 'Projet en retard : que faire ? Méthode et e-mail type',
    description: 'Mesurez le retard, choisissez entre quatre solutions et prévenez votre client : méthode pas à pas, exemple chiffré et e-mail type à copier.',
    resume: 'mesurer un retard de projet, choisir une solution et prévenir le client, avec un e-mail type.',
  },
  {
    path: '/kpi-gestion-de-projet', nom: 'Indicateurs de projet (KPI)', groupe: 'outils', maj: '2026-12-23', guide: true,
    title: 'KPI gestion de projet : 6 indicateurs et leur calcul',
    description: 'Six indicateurs pour savoir si un projet tiendra sa date : avancement, rythme, date prévue, ajouts, travail en cours, délai. Formules et exemple chiffré.',
    resume: 'six indicateurs de suivi de projet, leurs formules et un exemple chiffré.',
  },
  {
    path: '/a-propos', nom: 'À propos', groupe: 'entreprise', maj: '2026-12-23',
    title: 'À propos de CapJ, outil français de gestion de projet',
    description: 'CapJ met la date de livraison au premier plan de chaque projet. Pourquoi, ce que fait l\'outil, qui l\'édite (TALA, près de Montpellier) et nous joindre.',
    resume: 'pourquoi CapJ part de la date de livraison, qui l\'édite et comment nous joindre.',
  },
  {
    path: '/mentions-legales', nom: 'Mentions légales', groupe: 'legal', maj: '2026-12-03',
    title: 'Mentions légales | CapJ', description: 'Éditeur, hébergeur et propriété intellectuelle de CapJ, application de gestion de projet éditée par la SAS TALA.',
    resume: 'éditeur et hébergeur.',
  },
  {
    path: '/cgu', nom: 'CGU', groupe: 'legal', maj: '2026-12-03',
    title: 'Conditions générales d\'utilisation | CapJ', description: 'Conditions générales d\'utilisation de CapJ : offres, paiement, résiliation, données et responsabilités.',
    resume: 'conditions générales d\'utilisation.',
  },
  {
    path: '/confidentialite', nom: 'Confidentialité', groupe: 'legal', maj: '2026-12-03',
    title: 'Politique de confidentialité | CapJ', description: 'Quelles données personnelles CapJ traite, pourquoi, combien de temps, et comment exercer vos droits (RGPD).',
    resume: 'données personnelles et droits des utilisateurs.',
  },
];

export const pagePublique = (path: string): PagePublique | undefined => PAGES.find((p) => p.path === path);
export const pagesDuGroupe = (g: Groupe): PagePublique[] => PAGES.filter((p) => p.groupe === g && p.path !== '/');
export const adresse = (p: PagePublique): string => SITE + p.path;

// Données structurées (schema.org). Pas de balisage FAQ : Google ne l'affiche plus.
const EDITEUR = { '@type': 'Organization', '@id': `${SITE}/#editeur`, name: 'TALA', url: 'https://tala-solution.com', logo: `${SITE}/brand/icon-512.png` };
export function donneesStructurees(p: PagePublique): object {
  const graph: object[] = [EDITEUR];
  if (p.path === '/') {
    graph.push(
      { '@type': 'WebSite', '@id': `${SITE}/#site`, name: 'CapJ', url: `${SITE}/`, inLanguage: 'fr-FR', publisher: { '@id': EDITEUR['@id'] } },
      {
        '@type': 'SoftwareApplication', '@id': `${SITE}/#logiciel`, name: 'CapJ', url: `${SITE}/`, description: p.description,
        applicationCategory: 'BusinessApplication', operatingSystem: 'Web', inLanguage: 'fr-FR', image: `${SITE}/og-capj.png`, publisher: { '@id': EDITEUR['@id'] },
        offers: OFFRES.map((o) => ({ '@type': 'Offer', name: o.nom, price: String(o.prix), priceCurrency: 'EUR', url: `${SITE}/tarifs` })),
      },
    );
  } else {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Accueil', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: p.nom, item: adresse(p) },
      ],
    });
  }
  if (p.guide) {
    graph.push({
      '@type': 'Article', headline: p.title, description: p.description, mainEntityOfPage: adresse(p), inLanguage: 'fr-FR',
      image: `${SITE}/og-capj.png`, datePublished: '2026-12-23', dateModified: p.maj, author: { '@id': EDITEUR['@id'] }, publisher: { '@id': EDITEUR['@id'] },
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}
