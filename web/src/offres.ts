// Offres présentées au public (accueil, page Tarifs, données structurées).
// Prix validés le 6 décembre 2026 (HT, par mois, par organisation). Offre Gratuit : sans limite de durée.
export interface Offre { nom: string; prix: number; annuel: number | null; membres: string; projets: string; vedette?: boolean }
export const OFFRES: Offre[] = [
  { nom: 'Gratuit', prix: 0, annuel: null, membres: 'Jusqu\'à 5 membres', projets: '3 projets actifs' },
  { nom: 'Équipe', prix: 19, annuel: 190, membres: 'Jusqu\'à 15 membres', projets: '10 projets actifs' },
  { nom: 'Structure', prix: 29, annuel: 290, membres: 'Jusqu\'à 30 membres', projets: 'Projets illimités', vedette: true },
  { nom: 'Illimité', prix: 59, annuel: 590, membres: 'Membres illimités', projets: 'Projets illimités' },
];

// Comparatif de la page Tarifs : prix publics relevés sur les pages officielles, en dollars, par utilisateur et par mois
// avec paiement annuel (le tarif le plus bas de chacun). À revérifier régulièrement : changer alors aussi RELEVE_LE.
export const RELEVE_LE = '23 décembre 2026';
export const PAR_UTILISATEUR = [
  { nom: 'Trello Standard', prix: 5, source: 'https://trello.com/pricing' },
  { nom: 'monday Basique', prix: 9, source: 'https://monday.com/lang/fr/work-management/pricing' },
];
// Effectif maximal d'Équipe et de Structure, puis un effectif au-delà (monday passe sur devis après 40 personnes
// et vend ses places par groupes de 5 : garder des multiples de 5).
export const EFFECTIFS: { personnes: number; offre: string }[] = [
  { personnes: 15, offre: 'Équipe' }, { personnes: 30, offre: 'Structure' }, { personnes: 40, offre: 'Illimité' },
];
