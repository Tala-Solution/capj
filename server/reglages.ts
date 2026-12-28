// Réglages partagés par le serveur et l'interface.

// Mesure anonyme des écrans consultés (server/supervision.ts, web/src/mesure.ts), sans cookie ni identifiant.
// false : aucun signal n'est envoyé ni enregistré, et les pages légales l'indiquent. Le reste de la supervision
// (actions clés, entonnoir, activité des comptes, erreurs) vient du serveur et ne dépend pas de ce réglage.
export const MESURE_ECRANS: boolean = false;
