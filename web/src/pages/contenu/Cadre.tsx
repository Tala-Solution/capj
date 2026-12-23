// Cadre commun des pages publiques de contenu (produit, tarifs, guides et outils gratuits) :
// en-tête, fil d'Ariane, titre, « Voir aussi », appel à l'action et pied de page.
import { useEffect, type ReactNode } from 'react';
import { Link } from '../../router';
import { pagePublique } from '../../seo';
import { Arrow, useToast } from '../../ui';
import { LegalFooter } from '../Legal';

export const CONTACT = 'mailto:contact@tala-solution.com?subject=CapJ%20-%20D%C3%A9marrage%20accompagn%C3%A9';

// Titre de l'onglet lors d'une navigation interne (au premier affichage, il est déjà dans le HTML).
export function useTitre(path: string): void {
  useEffect(() => { document.title = pagePublique(path)?.title ?? 'CapJ'; }, [path]);
}

const enFrancais = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });

export function PageContenu({ path, titre, intro, actions, voirAussi, children }: {
  path: string; titre: string; intro: ReactNode; actions?: ReactNode; voirAussi: string[]; children: ReactNode;
}) {
  useTitre(path);
  const page = pagePublique(path)!;
  return (
    <div className="vitrine">
      <a className="skip" href="#contenu">Aller au contenu</a>
      <header className="v-barre"><div className="v-entete v-large">
        <Link href="/" className="v-marque"><img src="/logo.svg" alt="" width="30" height="30" />CapJ</Link>
        <nav aria-label="Navigation principale" className="v-nav">
          <Link href="/logiciel-gestion-projet-pme">Le logiciel</Link><Link href="/gestion-projet-claude">Avec Claude</Link><Link href="/tarifs">Tarifs</Link>
        </nav>
        <span className="spacer" />
        <Link href="/connexion" className="v-lien">Se connecter</Link>
        <Link href="/inscription" className="v-btn v-btn-violet v-btn-petit">Essayer<span className="v-cache-mobile">{' '}gratuitement</span><Arrow /></Link>
      </div></header>
      <main id="contenu" className="v-etroit guide">
        <nav aria-label="Fil d'Ariane" className="g-ariane"><Link href="/">Accueil</Link><span aria-hidden="true">›</span><span aria-current="page">{page.nom}</span></nav>
        <h1>{titre}</h1>
        <p className="v-intro">{intro}</p>
        {page.guide && <p className="g-maj">Par l'équipe CapJ, mis à jour le <time dateTime={page.maj}>{enFrancais(page.maj)}</time></p>}
        {actions && <div className="v-actions">{actions}</div>}
        {children}
        <h2>Voir aussi</h2>
        <ul>
          {voirAussi.map((p) => <li key={p}><Link href={p}>{pagePublique(p)!.nom}</Link></li>)}
        </ul>
      </main>
      <section className="v-large g-fin">
        <div className="v-final">
          <h2>Votre prochaine date mérite mieux qu'un tableur.</h2>
          <Link href="/inscription" className="v-btn v-btn-blanc">Commencer gratuitement<Arrow /></Link>
        </div>
      </section>
      <LegalFooter />
    </div>
  );
}

export const Commencer = () => <Link href="/inscription" className="v-btn v-btn-violet">Commencer gratuitement<Arrow /></Link>;

export function Questions({ liste }: { liste: [string, ReactNode][] }) {
  return (
    <>
      <h2>Questions fréquentes</h2>
      {liste.map(([q, r]) => <section key={q} className="g-question"><h3>{q}</h3><p>{r}</p></section>)}
    </>
  );
}

export function Tableau({ legende, entetes, lignes }: { legende: string; entetes: string[]; lignes: ReactNode[][] }) {
  return (
    <div className="g-tableau" tabIndex={0} role="region" aria-label={legende}>
      <table>
        <caption>{legende}</caption>
        <thead><tr>{entetes.map((e) => <th key={e} scope="col">{e}</th>)}</tr></thead>
        <tbody>{lignes.map((l, i) => <tr key={i}>{l.map((c, j) => (j === 0 ? <th key={j} scope="row">{c}</th> : <td key={j}>{c}</td>))}</tr>)}</tbody>
      </table>
    </div>
  );
}

// Texte prêt à l'emploi, avec un bouton « Copier ».
export function ACopier({ texte, quoi }: { texte: string; quoi: string }) {
  const { toast } = useToast();
  const copier = async () => {
    try { await navigator.clipboard.writeText(texte); toast(`${quoi} : copié.`); } catch { toast('Copie impossible : sélectionnez le texte.', { kind: 'err' }); }
  };
  return (
    <div className="g-copie">
      <pre>{texte}</pre>
      <button type="button" onClick={() => void copier()}>Copier</button>
    </div>
  );
}
