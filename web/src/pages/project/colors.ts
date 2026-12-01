// Couleurs du thème A2 : une couleur de statut par colonne, une couleur par domaine (toujours dans la palette TALA).
import type { Board, Column } from '../../types';

// Colonnes du flux principal : gris, violet, bleu… et rose pour la colonne « Fait ». Colonnes repliées : gris.
export function statusClass(board: Board, col: Column | undefined): string {
  if (!col) return 's0';
  if (col.is_done) return 's3';
  if (col.folded) return 's0';
  const main = board.columns.filter((c) => !c.folded && !c.is_done);
  return `s${Math.max(0, main.findIndex((c) => c.id === col.id)) % 3}`;
}

export function domainClass(board: Board, domainId: number | null): string {
  const i = board.domains.findIndex((d) => d.id === domainId);
  return `tag d${Math.max(0, i) % 4}`;
}
