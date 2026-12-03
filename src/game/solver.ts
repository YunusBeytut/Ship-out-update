import type { Level } from './types';
import { bodyCells, cellIndex, rayCells } from './rules';

type Board = Pick<Level, 'size' | 'ships' | 'rocks'>;

/**
 * deps[i] = gemi i'nin, çıkabilmek için beklemesi gereken gemilerin indeksleri
 * (gövdeleri i'nin ışınında olanlar). Bit maskesi yerine liste kullanır, bu yüzden
 * gemi sayısında üst sınır yoktur (eskiden 30'du).
 * Bir geminin ışını kayalığa değiyorsa o gemi asla çıkamaz: null döner.
 */
export function buildDeps(board: Board): number[][] | null {
  const { size, ships, rocks } = board;
  const owner = new Int16Array(size * size).fill(-1);
  ships.forEach((s, i) => {
    for (const c of bodyCells(s)) owner[cellIndex(c.x, c.y, size)] = i;
  });
  const rockSet = new Set(rocks.map((r) => cellIndex(r.x, r.y, size)));
  const deps: number[][] = ships.map(() => []);
  for (let i = 0; i < ships.length; i++) {
    const seen = new Set<number>();
    for (const c of rayCells(ships[i], size)) {
      const idx = cellIndex(c.x, c.y, size);
      if (rockSet.has(idx)) return null;
      const o = owner[idx];
      if (o >= 0 && !seen.has(o)) {
        seen.add(o);
        deps[i].push(o);
      }
    }
  }
  // Bağlı çift tek parça gibi çıkar: iki gemi aynı bağımlılık kümesini paylaşır (birbirleri hariç).
  const pairs = new Map<number, number[]>();
  ships.forEach((s, i) => {
    if (s.pair === undefined) return;
    const l = pairs.get(s.pair);
    if (l) l.push(i);
    else pairs.set(s.pair, [i]);
  });
  for (const [a, b] of pairs.values()) {
    if (b === undefined) continue;
    const u = new Set([...deps[a], ...deps[b]]);
    u.delete(a);
    u.delete(b);
    deps[a] = [...u];
    deps[b] = [...u];
  }
  return deps;
}

/** Çıkabilen herhangi birini kaldır, tekrarla. Çözülürse çıkış sırasını (indeksler) döner. */
export function solve(board: Board): number[] | null {
  const deps = buildDeps(board);
  if (!deps) return null;
  const n = board.ships.length;
  const removed = new Array<boolean>(n).fill(false);
  const order: number[] = [];
  while (order.length < n) {
    let found = -1;
    for (let i = 0; i < n; i++) {
      if (removed[i]) continue;
      if (deps[i].every((j) => removed[j])) {
        found = i;
        break;
      }
    }
    if (found < 0) return null;
    removed[found] = true;
    order.push(found);
  }
  return order;
}

export const isSolvable = (board: Board) => solve(board) !== null;

/** Alt küme DP ile farklı geçerli çıkış sıralarının sayısı. N <= 20 (sadece testler için). */
export function countSolutions(board: Board): number {
  const lists = buildDeps(board);
  if (!lists) return 0;
  const n = board.ships.length;
  if (n > 20) throw new Error('countSolutions: en fazla 20 gemi');
  const deps = lists.map((l) => l.reduce((m, j) => m | (1 << j), 0));
  const full = (1 << n) - 1;
  const dp = new Float64Array(1 << n);
  dp[0] = 1;
  for (let mask = 0; mask < full; mask++) {
    if (dp[mask] === 0) continue;
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) continue;
      if ((deps[i] & ~mask) === 0) dp[mask | (1 << i)] += dp[mask];
    }
  }
  return dp[full];
}