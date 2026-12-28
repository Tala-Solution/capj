// Réglages PostHog, partagés par le serveur et l'interface (web/src/mesure.ts).
// La clé de projet (phc_…) est publique : elle est visible dans tout navigateur qui l'utilise, ce n'est pas un secret.
// Clé vide : tout est coupé (pas de bandeau, aucun envoi) et les pages légales l'indiquent.
export const POSTHOG_CLE: string = '';
export const POSTHOG_HOTE = 'https://eu.i.posthog.com';               // région Union européenne
export const POSTHOG_FICHIERS = 'https://eu-assets.i.posthog.com';    // réglages lus par la bibliothèque
