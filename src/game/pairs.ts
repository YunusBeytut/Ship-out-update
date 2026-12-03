import type { Level, Ship } from './types';
import { bodyCells } from './rules';
import { seededRng } from './rng';
import { buildDeps, isSolvable } from './solver';
import { analyze } from './difficulty';

/** Bağlı gemilerin ilk geldiği level. */
export const PAIR_FROM = 12;
export const PAIR_MAX = 3;

/**
 * Bu levelde kaç bağlı çift olsun?
 * İlk çift 12. levelde; sonra 3 ve 4 level arayla (7'lik döngüde 0 ve 3. level); her 5. (kolay) level boş.
 * Sayı çok yavaş artar: 1 çift, 92. levelden sonra 2, 172'den sonra 3.
 */
export function pairCountFor(n: number): number {
  if (n < PAIR_FROM || n % 5 === 0) return 0;
  const k = (n - PAIR_FROM) % 7;
  if (k !== 0 && k !== 3) return 0;
  return Math.min(PAIR_MAX, 1 + Math.floor((n - PAIR_FROM) / 80));
}

type Pt = { x: number; y: number };
const center = (s: Ship): Pt => {
  const b = bodyCells(s);
  return { x: b.reduce((a, c) => a + c.x, 0) / b.length + 0.5, y: b.reduce((a, c) => a + c.y, 0) / b.length + 0.5 };
};
/** İki geminin gövdeleri yan yana ya da çapraz komşu mu? */
const near = (a: Ship, b: Ship) =>
  bodyCells(a).some((c) => bodyCells(b).some((d) => Math.abs(c.x - d.x) <= 1 && Math.abs(c.y - d.y) <= 1));
const ccw = (a: Pt, b: Pt, c: Pt) => (c.y - a.y) * (b.x - a.x) > (b.y - a.y) * (c.x - a.x);
const crosses = (a: Pt, b: Pt, c: Pt, d: Pt) => ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);

/**
 * Üretilmiş levelden yeni bir level döner; bazı gemi çiftlerine `pair` verir.
 * Eş seçimi seed'li (aynı level herkeste aynı). Çözücü her çifti doğrular:
 * çözülemez yapan ya da biri diğerinin yoluna bakan çift atlanır, yani çözülemez level çıkmaz.
 */
export function applyPairs(level: Level): Level {
  const want = pairCountFor(level.levelNo);
  if (want === 0) return level;
  const { size, rocks } = level;
  const rng = seededRng(level.levelNo * 104729 + 7);
  let ships = level.ships.map((s) => ({ ...s }));
  const n = ships.length;

  for (let p = 0; p < want; p++) {
    const deps = buildDeps({ size, ships, rocks });
    if (!deps) break;
    let done = false;
    for (let t = 0; t < 80 && !done; t++) {
      const i = rng.int(n);
      const j = rng.int(n);
      if (i === j || ships[i].pair !== undefined || ships[j].pair !== undefined) continue;
      if (deps[i].includes(j) || deps[j].includes(i)) continue; // biri diğerinin yolunda: karışık
      if (deps[i].length + deps[j].length === 0) continue; // ikisi de baştan serbest: bağ anlamsız
      // Başka çiftlerle karışmasın: komşu olmasın, bağ çizgileri kesişmesin.
      const others = ships.filter((o) => o.pair !== undefined);
      if (others.some((o) => near(ships[i], o) || near(ships[j], o))) continue;
      const ci = center(ships[i]);
      const cj = center(ships[j]);
      let tangled = false;
      for (let q = 0; q < p && !tangled; q++) {
        const [a, b] = others.filter((o) => o.pair === q);
        if (a && b && crosses(ci, cj, center(a), center(b))) tangled = true;
      }
      if (tangled) continue;
      const next = ships.map((s, k) => (k === i || k === j ? { ...s, pair: p } : s));
      if (!isSolvable({ size, ships: next, rocks })) continue;
      ships = next;
      done = true;
    }
  }
  if (!ships.some((s) => s.pair !== undefined)) return level;
  return { ...level, ships, difficulty: analyze({ size, ships, rocks }).score };
}