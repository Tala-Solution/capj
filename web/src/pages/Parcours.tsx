// Graphique du parcours : une colonne par écran successif de la visite, un ruban par passage d'un écran au suivant.
// Dans chaque barre, la partie grise du bas est la part des visites arrêtées là.
import { useMemo, useState } from 'react';
import { estSaas, nomEcran, nombre, pct, Vide } from './Supervision';

export interface Passage { etape: number; de: string; vers: string; n: number }
interface Noeud { ecran: string; n: number; arrets: number; x: number; y: number; h: number }
interface Ruban { de: Noeud; vers: Noeud; n: number; y1: number; y2: number; h: number }

const PAR_COLONNE = 6;      // écrans nommés par colonne ; les suivants sont regroupés
const AUTRES = 'autres';
const LARGEUR = 1080, BARRE = 14, HAUT = 30, HAUTEUR_MAX = 340, PAS_MIN = 36, ECART = 14;
const nom = (e: string): string => (e === AUTRES ? 'Autres pages' : nomEcran(e));
const court = (s: string): string => (s.length > 24 ? `${s.slice(0, 23)}…` : s);
const rang = (i: number): string => (i === 0 ? 'Arrivée' : `${i + 1}e écran`);

function disposer(passages: Passage[], etapes: number): { colonnes: Noeud[][]; rubans: Ruban[]; hauteur: number } {
  // 1. Écrans gardés dans chaque colonne, du plus vu au moins vu.
  const gardes = Array.from({ length: etapes }, (_, i) => {
    const totaux = new Map<string, number>();
    for (const p of passages) if (p.etape === i + 1) totaux.set(p.vers, (totaux.get(p.vers) ?? 0) + p.n);
    const classes = [...totaux].sort((a, b) => b[1] - a[1]).map(([e]) => e);
    return new Set(classes.length > PAR_COLONNE + 1 ? classes.slice(0, PAR_COLONNE) : classes);
  });
  const place = (i: number, e: string): string => (gardes[i].has(e) ? e : AUTRES);
  // 2. Barres : entrées, et arrêts = entrées moins passages vers l'écran suivant.
  const colonnes = gardes.map((_, i) => {
    const noeuds = new Map<string, Noeud>();
    for (const p of passages) {
      if (p.etape !== i + 1) continue;
      const e = place(i, p.vers);
      const d = noeuds.get(e) ?? { ecran: e, n: 0, arrets: 0, x: 0, y: 0, h: 0 };
      d.n += p.n;
      noeuds.set(e, d);
    }
    for (const d of noeuds.values()) {
      const suites = passages.reduce((s, p) => (p.etape === i + 2 && place(i, p.de) === d.ecran ? s + p.n : s), 0);
      d.arrets = Math.max(0, d.n - suites);
    }
    return [...noeuds.values()].sort((a, b) => Number(a.ecran === AUTRES) - Number(b.ecran === AUTRES) || b.n - a.n);
  });
  const echelle = HAUTEUR_MAX / Math.max(1, ...colonnes.map((c) => c.reduce((s, d) => s + d.n, 0)));
  let hauteur = 0;
  colonnes.forEach((c, i) => {
    let y = HAUT;
    for (const d of c) {
      d.x = i * (LARGEUR / etapes);
      d.y = y;
      d.h = Math.max(2, d.n * echelle);
      y += Math.max(d.h, PAS_MIN) + ECART;
    }
    hauteur = Math.max(hauteur, y);
  });
  // 3. Rubans, empilés dans l'ordre des barres de part et d'autre.
  const rubans: Ruban[] = [];
  for (let i = 0; i + 1 < etapes; i++) {
    const arrivee = new Map(colonnes[i + 1].map((d) => [d, d.y]));
    for (const de of colonnes[i]) {
      let y1 = de.y;
      for (const vers of colonnes[i + 1]) {
        const n = passages.reduce((s, p) => (p.etape === i + 2 && place(i, p.de) === de.ecran && place(i + 1, p.vers) === vers.ecran ? s + p.n : s), 0);
        if (!n) continue;
        const h = Math.max(1, n * echelle), y2 = arrivee.get(vers)!;
        rubans.push({ de, vers, n, y1, y2, h });
        y1 += h;
        arrivee.set(vers, y2 + h);
      }
    }
  }
  return { colonnes, rubans, hauteur };
}

export function Parcours({ passages, etapes }: { passages: Passage[]; etapes: number }) {
  const { colonnes, rubans, hauteur } = useMemo(() => disposer(passages, etapes), [passages, etapes]);
  const [actif, setActif] = useState<Noeud | Ruban | null>(null);
  if (!colonnes[0].length) return <Vide>Aucune visite mesurée sur la période. Le graphique se remplira avec les prochaines visites.</Vide>;
  const visites = colonnes[0].reduce((s, d) => s + d.n, 0);
  const lire = (a: Noeud | Ruban): string => ('vers' in a
    ? `${nom(a.de.ecran)} → ${nom(a.vers.ecran)} : ${nombre(a.n)} (${pct(a.n, a.de.n)} des passages sur « ${nom(a.de.ecran)} »)`
    : `${nom(a.ecran)} : ${nombre(a.n)} ${a.n > 1 ? 'passages' : 'passage'}, dont ${nombre(a.arrets)} où la visite s'arrête (${pct(a.arrets, a.n)})`);
  const lie = (r: Ruban): boolean => !actif || actif === r || actif === r.de || actif === r.vers;
  const suivi = (a: Noeud | Ruban) => ({
    tabIndex: 0, role: 'img', 'aria-label': lire(a),
    onMouseEnter: () => setActif(a), onFocus: () => setActif(a), onBlur: () => setActif(null),
  });
  const teinte = (e: string): string => (e === AUTRES || e === 'autre' ? 'p-autre' : estSaas(e) ? 'p-saas' : 'p-site');
  return (
    <div className="parcours">
      <p className="small s-lecture" role="status">{actif ? lire(actif) : <span className="muted">{nombre(visites)} {visites > 1 ? 'visites' : 'visite'}. Survolez une page ou un ruban pour lire le détail.</span>}</p>
      <div className="row small muted p-legende"><span><i className="p-site" />Site</span><span><i className="p-saas" />Application</span><span><i className="p-arret" />Visite arrêtée ici</span></div>
      <div className="p-cadre">
        <svg viewBox={`0 0 ${LARGEUR} ${hauteur}`} role="group" aria-label="Parcours des visites, écran par écran" onMouseLeave={() => setActif(null)}>
          {colonnes.map((c, i) => c.length > 0 && <text key={i} x={i * (LARGEUR / etapes)} y={14} className="p-rang">{rang(i)}</text>)}
          {rubans.map((r) => {
            const x1 = r.de.x + BARRE, x2 = r.vers.x, m = (x1 + x2) / 2;
            return (
              <path key={`${r.de.x}|${r.de.ecran}|${r.vers.ecran}`} className={`p-ruban ${teinte(r.de.ecran)}${lie(r) ? '' : ' p-efface'}`} {...suivi(r)}
                d={`M${x1},${r.y1}C${m},${r.y1} ${m},${r.y2} ${x2},${r.y2}V${r.y2 + r.h}C${m},${r.y2 + r.h} ${m},${r.y1 + r.h} ${x1},${r.y1 + r.h}Z`} />
            );
          })}
          {colonnes.flat().map((d) => {
            const arret = d.h * (d.arrets / d.n);
            return (
              <g key={`${d.x}|${d.ecran}`} className="p-noeud" {...suivi(d)}>
                <rect x={d.x} y={d.y} width={LARGEUR / etapes - 30} height={Math.max(d.h, PAS_MIN)} fill="transparent" />
                <rect x={d.x} y={d.y} width={BARRE} height={d.h - arret} className={teinte(d.ecran)} />
                <rect x={d.x} y={d.y + d.h - arret} width={BARRE} height={arret} className="p-arret" />
                <text x={d.x + BARRE + 7} y={d.y + 13}>{court(nom(d.ecran))}</text>
                <text x={d.x + BARRE + 7} y={d.y + 29} className="p-detail">{nombre(d.n)} · {pct(d.arrets, d.n)} s'arrêtent</text>
              </g>
            );
          })}
        </svg>
      </div>
      <details className="small">
        <summary>Voir les passages en tableau</summary>
        <div style={{ overflowX: 'auto' }}><table className="list">
          <thead><tr><th>De</th><th>Vers</th><th>Rang</th><th className="s-nombre">Visites</th></tr></thead>
          <tbody>{passages.filter((p) => p.etape <= etapes).slice(0, 100).map((p) => (
            <tr key={`${p.etape}|${p.de}|${p.vers}`}><td>{p.de ? nom(p.de) : 'Extérieur'}</td><td>{nom(p.vers)}</td><td>{rang(p.etape - 1)}</td><td className="s-nombre">{nombre(p.n)}</td></tr>
          ))}</tbody>
        </table></div>
      </details>
    </div>
  );
}
