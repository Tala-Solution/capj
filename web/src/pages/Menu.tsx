// Barre de menus commune à toutes les pages publiques (accueil, contenu, pages légales).
// Variante « A · Deux menus déroulants » validée le 23 décembre 2026 : Produit et Outils gratuits s'ouvrent au clic ;
// sous 860 px, tout passe dans un panneau ouvert par le bouton Menu.
// Les liens des menus fermés restent dans le HTML (attribut hidden) : les moteurs de recherche les suivent.
import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useLocation } from '../router';
import { Arrow } from '../ui';

interface Entree { href: string; nom: string; texte: string; icone: ReactNode; nouveau?: boolean }
type Rubrique = 'produit' | 'outils';

const MENUS: { id: Rubrique; titre: string; liens: Entree[] }[] = [
  {
    id: 'produit', titre: 'Produit', liens: [
      { href: '/logiciel-gestion-projet-pme', nom: 'Gestion de projet pour PME', texte: 'Pour les équipes de 2 à 30 personnes', icone: <><path d="M4 20V8l8-4 8 4v12" /><path d="M9 20v-5h6v5" /><path d="M8 11h.01M12 11h.01M16 11h.01" /></> },
      { href: '/tableau-kanban-en-ligne', nom: 'Tableau Kanban en ligne', texte: 'Colonnes, limites et temps réel', icone: <><rect x="4" y="4" width="4" height="16" rx="1.5" /><rect x="10" y="4" width="4" height="10" rx="1.5" /><rect x="16" y="4" width="4" height="13" rx="1.5" /></> },
      { href: '/gestion-projet-claude', nom: 'Gérer ses projets avec Claude', texte: 'Vos tickets depuis une conversation', nouveau: true, icone: <><path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-6l-5 4v-4H6a2 2 0 0 1-2-2z" /><path d="M8.5 10h7" /></> },
      { href: '/#semaine', nom: 'Comment ça marche', texte: 'Une semaine avec CapJ', icone: <><circle cx="12" cy="12" r="8" /><path d="M10.5 9l4.5 3-4.5 3z" /></> },
    ],
  },
  {
    id: 'outils', titre: 'Outils gratuits', liens: [
      { href: '/calcul-jours-ouvres', nom: 'Calcul des jours ouvrés', texte: 'Entre deux dates, jours fériés exclus', icone: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M4 10h16M9 3v4M15 3v4M9.5 15l2 2 3.5-3.5" /></> },
      { href: '/retroplanning', nom: 'Rétroplanning', texte: 'Méthode et modèle Excel gratuit', icone: <><path d="M20 6H9M20 12H6M20 18h-8" /><path d="M7 3L4 6l3 3" /></> },
      { href: '/journal-des-decisions', nom: 'Journal des décisions', texte: 'Modèle Excel gratuit', icone: <><path d="M6 4h11a2 2 0 0 1 2 2v14H8a2 2 0 0 1-2-2z" /><path d="M10 9h5M10 13h5" /></> },
      { href: '/retard-projet', nom: 'Projet en retard : que faire ?', texte: 'Quatre solutions et un e-mail type', icone: <><circle cx="12" cy="13" r="7" /><path d="M12 9v4l2.5 2M9 3h6" /></> },
      { href: '/kpi-gestion-de-projet', nom: 'Indicateurs de projet (KPI)', texte: 'Six indicateurs et leur calcul', icone: <><path d="M4 20h16" /><path d="M7 16v-4M12 16V8M17 16V5" /></> },
    ],
  },
];

export function MenuPublic() {
  const { pathname } = useLocation();
  const rubriqueCourante = MENUS.find((m) => m.liens.some((l) => l.href === pathname))?.id ?? null;
  const [ouvert, setOuvert] = useState<Rubrique | null>(null);
  const [mobile, setMobile] = useState(false); // panneau ouvert sur petit écran
  const barre = useRef<HTMLElement>(null);

  const fermer = () => { setOuvert(null); setMobile(false); };
  const basculerMobile = () => {
    setOuvert(mobile ? null : rubriqueCourante ?? 'produit');
    setMobile(!mobile);
  };

  // Clic en dehors de la barre : on ferme.
  useEffect(() => {
    if (!ouvert && !mobile) return;
    const dehors = (e: PointerEvent) => { if (!barre.current?.contains(e.target as Node)) fermer(); };
    document.addEventListener('pointerdown', dehors);
    return () => document.removeEventListener('pointerdown', dehors);
  }, [ouvert, mobile]);

  // Panneau mobile : la page ne défile pas derrière, et il se ferme si la fenêtre s'élargit.
  useEffect(() => {
    if (!mobile) return;
    const large = window.matchMedia('(min-width: 861px)');
    const avant = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    large.addEventListener('change', fermer);
    return () => { document.body.style.overflow = avant; large.removeEventListener('change', fermer); };
  }, [mobile]);

  // Échap ferme et rend la main au bouton qui avait ouvert.
  const clavier = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || (!ouvert && !mobile)) return;
    barre.current?.querySelector<HTMLElement>(mobile ? '.m-bouton' : `[aria-controls="menu-${ouvert}"]`)?.focus();
    fermer();
  };
  // Tabulation hors de la barre : on ferme.
  const sortie = (e: FocusEvent) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) fermer(); };
  const courant = (href: string) => (href === pathname ? 'page' as const : undefined);

  return (
    <header className={`v-barre${mobile ? ' m-ouverte' : ''}`} ref={barre} onKeyDown={clavier} onBlur={sortie}><div className="v-entete v-large">
      <Link href="/" className="v-marque" onClick={fermer}><img src="/logo.svg" alt="" width="30" height="30" />CapJ</Link>
      <button type="button" className="m-bouton" aria-label="Menu" aria-expanded={mobile} aria-controls="menu-public" onClick={basculerMobile}>
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24"><path d={mobile ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'} /></svg>
      </button>
      <nav id="menu-public" aria-label="Navigation principale" className="v-nav">
        {MENUS.map(({ id, titre, liens }) => (
          <div key={id} className="m-rubrique">
            <button type="button" className={`m-titre${rubriqueCourante === id ? ' m-courant' : ''}`} aria-expanded={ouvert === id} aria-controls={`menu-${id}`} onClick={() => setOuvert(ouvert === id ? null : id)}>
              {titre}<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg>
            </button>
            <ul id={`menu-${id}`} className="m-liste" hidden={ouvert !== id}>
              {liens.map((l) => {
                const contenu = (
                  <>
                    <span className="m-icone"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">{l.icone}</svg></span>
                    <span><b>{l.nom}{l.nouveau && <em>Nouveau</em>}</b><small>{l.texte}</small></span>
                  </>
                );
                // Une ancre a besoin du navigateur pour défiler jusqu'à la section : lien ordinaire.
                return (
                  <li key={l.href}>
                    {l.href.includes('#')
                      ? <a href={l.href} onClick={fermer}>{contenu}</a>
                      : <Link href={l.href} aria-current={courant(l.href)} onClick={fermer}>{contenu}</Link>}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        <Link href="/tarifs" className="m-lien" aria-current={courant('/tarifs')} onClick={fermer}>Tarifs</Link>
        <Link href="/a-propos" className="m-lien" aria-current={courant('/a-propos')} onClick={fermer}>À propos</Link>
        <Link href="/connexion" className="m-connexion" onClick={fermer}>Se connecter</Link>
      </nav>
      <span className="spacer" />
      <Link href="/connexion" className="v-lien">Se connecter</Link>
      <Link href="/inscription" className="v-btn v-btn-violet v-btn-petit">Essayer<span className="v-cache-mobile">{' '}gratuitement</span><Arrow /></Link>
    </div></header>
  );
}
