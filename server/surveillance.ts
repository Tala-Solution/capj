// Erreurs du serveur envoyées à PostHog (Error tracking). Aucune donnée d'utilisateur : ni compte, ni adresse IP,
// ni contenu de la requête ; seulement le type d'erreur, le message sans ses valeurs, la pile et la route.
import path from 'node:path';
import { POSTHOG_CLE, POSTHOG_HOTE } from './posthog.ts';

export type Signaler = (erreur: unknown, origine: string) => Promise<void>;

const RACINE = path.join(import.meta.dirname, '..');
const MAX_PAR_MINUTE = 30; // une panne générale ne doit pas épuiser le quota PostHog

// Les messages de PostgreSQL ou de Node citent parfois une valeur saisie, ou une adresse e-mail.
export const masquer = (texte: string): string => texte
  .replace(/"[^"]*"|'[^']*'|«[^»]*»/g, '"…"')
  .replace(/[^\s@<>]+@[^\s@<>]+/g, '…@…')
  .slice(0, 500);

function pile(stack = ''): object[] {
  const frames = stack.split('\n').flatMap((ligne) => {
    const m = /^\s*at (?:(.*?) \()?((?:file:\/\/|node:|\/|[A-Za-z]:).*?):(\d+):(\d+)\)?$/.exec(ligne);
    if (!m) return [];
    const fichier = m[2].replace(/^file:\/\//, '').replace(RACINE + path.sep, '');
    return [{
      platform: 'custom', lang: 'javascript', function: m[1] || '<anonyme>', filename: fichier,
      lineno: Number(m[3]), colno: Number(m[4]), resolved: true, in_app: !/node_modules|^node:/.test(fichier),
    }];
  });
  return frames.reverse(); // PostHog attend l'appel le plus récent en dernier
}

export function evenement(erreur: unknown, origine: string, cle: string): object {
  const e = erreur instanceof Error ? erreur : new Error(String(erreur));
  const code = (e as { code?: unknown }).code;
  return {
    api_key: cle,
    event: '$exception',
    distinct_id: 'serveur-capj',
    timestamp: new Date().toISOString(),
    properties: {
      $process_person_profile: false, // pas de fiche de personne
      $geoip_disable: true,
      $lib: 'capj-serveur',
      origine,
      ...(typeof code === 'string' ? { code } : {}),
      $exception_level: 'error',
      $exception_list: [{ type: e.name, value: masquer(e.message), mechanism: { handled: true, synthetic: false }, stacktrace: { type: 'raw', frames: pile(e.stack) } }],
    },
  };
}

export function creerSignalement(cle = POSTHOG_CLE, envoyer: typeof fetch = fetch): Signaler {
  if (!cle) return async () => {};
  let debut = 0, envois = 0;
  return async (erreur, origine) => {
    if (Date.now() - debut > 60_000) { debut = Date.now(); envois = 0; }
    if (++envois > MAX_PAR_MINUTE) return;
    try {
      const r = await envoyer(`${POSTHOG_HOTE}/i/v0/e/`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(evenement(erreur, origine, cle)), signal: AbortSignal.timeout(3000),
      });
      if (!r.ok) console.warn(`PostHog : envoi refusé (${r.status}).`);
    } catch (e) { console.warn('PostHog : envoi impossible :', (e as Error).message); } // ne gêne jamais l'application
  };
}
