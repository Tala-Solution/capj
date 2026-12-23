// Rendu des pages publiques en HTML, à la compilation (voir scripts/prerender.ts).
import { renderToString } from 'react-dom/server';
import { Racine } from './Racine';
import { preparerChemin } from './router';

export { adresse, donneesStructurees, PAGES, SITE } from './seo';
export function rendre(path: string): string {
  preparerChemin(path);
  return renderToString(<Racine prepare />);
}
