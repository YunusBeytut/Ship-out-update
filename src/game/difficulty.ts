import type { Level } from './types';
import { buildDeps } from './solver';

type Board = Pick<Level, 'size' | 'ships' | 'rocks'>;

export type Analysis = {
  n: number;
  free: number; // başta ışını boş gemi sayısı
  depth: number; // bağımlılık grafiğindeki en uzun zincir (gemi sayısı olarak)
  score: number;
};

/** skor = 3 × zincirDerinliği + 2 × (N − baştaÇıkabilen) + N. Ağırlıklar playtestte ayarlanır. */
export function analyze(board: Board): Analysis {
  const deps = buildDeps(board);
  if (!deps) throw new Error('analyze: çözülemez tahta');
  const n = board.ships.length;
  const memo = new Array<number>(n).fill(0);
  const depthOf = (i: number): number => {
    if (memo[i]) return memo[i];
    let best = 0;
    for (const j of deps[i]) best = Math.max(best, depthOf(j));
    return (memo[i] = best + 1);
  };
  let depth = 0;
  let free = 0;
  for (let i = 0; i < n; i++) {
    depth = Math.max(depth, depthOf(i));
    if (deps[i].length === 0) free++;
  }
  return { n, free, depth, score: 3 * depth + 2 * (n - free) + n };
}