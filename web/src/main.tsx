// Point d'entrée de l'interface CapJ (React).
import { createRoot, hydrateRoot } from 'react-dom/client';
import { surveillerErreurs } from './mesure';
import { Racine } from './Racine';
import './styles.css';

surveillerErreurs();
const root = document.getElementById('root')!;
// Pages publiques : le HTML est déjà là (scripts/prerender.ts), React s'y raccorde. Application : page vide à remplir.
if (root.firstElementChild) hydrateRoot(root, <Racine prepare />);
else createRoot(root).render(<Racine prepare={false} />);
