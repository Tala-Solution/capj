// Offres présentées au public (accueil, page Tarifs, données structurées).
// Prix validés le 6 décembre 2026 (HT, par mois, par organisation). Offre Gratuit : sans limite de durée.
export interface Offre { nom: string; prix: number; annuel: number | null; membres: string; projets: string; vedette?: boolean }
export const OFFRES: Offre[] = [
  { nom: 'Gratuit', prix: 0, annuel: null, membres: 'Jusqu\'à 5 membres', projets: '3 projets actifs' },
  { nom: 'Équipe', prix: 19, annuel: 190, membres: 'Jusqu\'à 15 membres', projets: '10 projets actifs' },
  { nom: 'Structure', prix: 29, annuel: 290, membres: 'Jusqu\'à 30 membres', projets: 'Projets illimités', vedette: true },
  { nom: 'Illimité', prix: 59, annuel: 590, membres: 'Membres illimités', projets: 'Projets illimités' },
];

// Comparatif de la page Tarifs : prix par utilisateur et par mois pris comme exemple (HT), sans viser un outil précis.
export const PRIX_PAR_UTILISATEUR = 5;
// Effectif maximal d'Équipe et de Structure, puis un effectif au-delà.
export const EFFECTIFS: { personnes: number; offre: string }[] = [
  { personnes: 15, offre: 'Équipe' }, { personnes: 30, offre: 'Structure' }, { personnes: 40, offre: 'Illimité' },
];
