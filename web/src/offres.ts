// Offres présentées au public (accueil, page Tarifs, données structurées).
// Prix validés le 23 décembre 2026 (HT, par mois, par organisation). Offre Gratuit : sans limite de durée.
export interface Offre { nom: string; prix: number; annuel: number | null; membres: string; projets: string; vedette?: boolean }
export const OFFRES: Offre[] = [
  { nom: 'Gratuit', prix: 0, annuel: null, membres: 'Jusqu\'à 3 membres', projets: '2 projets actifs' },
  { nom: 'Équipe', prix: 29, annuel: 290, membres: 'Jusqu\'à 15 membres', projets: 'Projets illimités', vedette: true },
  { nom: 'Illimité', prix: 79, annuel: 790, membres: 'Membres illimités', projets: 'Projets illimités' },
];

// Comparatif de la page Tarifs : prix par utilisateur et par mois pris comme exemple (HT), sans viser un outil précis.
export const PRIX_PAR_UTILISATEUR = 5;
// Effectif maximal d'Équipe, puis deux effectifs au-delà.
export const EFFECTIFS: { personnes: number; offre: string }[] = [
  { personnes: 15, offre: 'Équipe' }, { personnes: 30, offre: 'Illimité' }, { personnes: 40, offre: 'Illimité' },
];
