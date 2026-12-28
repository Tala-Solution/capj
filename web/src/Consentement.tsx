// Bandeau de consentement à la mesure d'usage : accepter et refuser sont au même niveau. Choix modifiable à tout moment.
import { useEffect, useState } from 'react';
import { choisir, lireChoix, MESURE_ACTIVE, suivreChoix } from './mesure';
import { Link } from './router';
import { Button } from './ui';

export function Consentement() {
  // Affiché après le premier rendu : absent des pages préparées à la compilation.
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => {
    if (!MESURE_ACTIVE) return;
    const lire = () => setOuvert(lireChoix() === null);
    lire();
    return suivreChoix(lire);
  }, []);
  if (!ouvert) return null;
  return (
    <section className="consentement" aria-label="Mesure d'usage">
      <p>Acceptez-vous que CapJ mesure l'usage du site et ses erreurs, avec PostHog ? Cela nous aide à l'améliorer. Le contenu de vos projets n'est jamais transmis. <Link href="/confidentialite">En savoir plus</Link></p>
      <div className="consentement-choix">
        <Button onClick={() => choisir('non')}>Refuser</Button>
        <Button onClick={() => choisir('oui')}>Accepter</Button>
      </div>
    </section>
  );
}

// Rouvre le bandeau et retire l'accord donné, le temps de choisir à nouveau.
export const GererMesure = () => (MESURE_ACTIVE
  ? <button type="button" className="lien-mesure" onClick={() => choisir(null)}>Gérer mes cookies</button> : null);
