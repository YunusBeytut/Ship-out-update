import { describe, it, expect } from 'vitest';
import type { Level, Ship } from '../src/game/types';
import { bodyCells, canExit, rayCells } from '../src/game/rules';
import { solve, countSolutions } from '../src/game/solver';
import { analyze } from '../src/game/difficulty';
import { seededRng } from '../src/game/rng';
import { buildLevel } from '../src/game/levelConfig';

const mk = (id: number, x: number, y: number, len: 2 | 3 | 4, dir: Ship['dir']): Ship => ({
  id, x, y, len, dir, kind: 'balikci',
});

// 4x4. A serbest. C serbest. B'nin ışını (1,0) C'nin gövdesinde: B, C'ye bağımlı.
const A = mk(0, 3, 3, 2, 'E');
const B = mk(1, 1, 1, 2, 'N');
const C = mk(2, 1, 0, 2, 'W');
const hand: Level = {
  levelNo: 0, size: 4, ships: [A, B, C], rocks: [], difficulty: 0, seed: 0, generatorVersion: 1,
};

describe('rules', () => {
  it('gövde baştan geriye uzanır', () => {
    expect(bodyCells(B)).toEqual([{ x: 1, y: 1 }, { x: 1, y: 2 }]);
  });
  it('ışın baştan kenara kadar', () => {
    expect(rayCells(B, 4)).toEqual([{ x: 1, y: 0 }]);
    expect(rayCells(A, 4)).toEqual([]);
  });
  it('canExit engelleri ve kayayı görür', () => {
    expect(canExit(A, hand.ships, [], 4)).toBe(true);
    expect(canExit(B, hand.ships, [], 4)).toBe(false);
    expect(canExit(B, [A, B], [], 4)).toBe(true);
    expect(canExit(B, [A, B], [{ x: 1, y: 0 }], 4)).toBe(false);
  });
});

describe('solver', () => {
  it('elle örnek: çözülür, 3 farklı sıra', () => {
    const order = solve(hand)!;
    expect(order).not.toBeNull();
    expect(order.indexOf(2)).toBeLessThan(order.indexOf(1)); // C, B'den önce
    expect(countSolutions(hand)).toBe(3);
  });
  it('analiz', () => {
    const a = analyze(hand);
    expect(a).toMatchObject({ n: 3, free: 2, depth: 2 });
  });
  it('kayalıkla kapanan gemi çözülemez', () => {
    expect(solve({ ...hand, rocks: [{ x: 0, y: 0 }] })).toBeNull();
  });
});

describe('rng', () => {
  it('seed aynıysa dizi aynı', () => {
    const a = seededRng(7), b = seededRng(7);
    expect([a.next(), a.next()]).toEqual([b.next(), b.next()]);
  });
});

describe('generator', () => {
  it('ilk 300 level çözülebilir ve üretim sırası (S1..SN) geçerli bir çıkış sırası', () => {
    for (let n = 1; n <= 300; n++) {
      const level = buildLevel(n);
      expect(solve(level), `level ${n}`).not.toBeNull();
      // generator'ün S1..SN sırası, tahtayı sırayla boşaltabilmeli
      let remaining = [...level.ships];
      for (const s of level.ships) {
        expect(canExit(s, remaining, level.rocks, level.size), `level ${n} gemi ${s.id}`).toBe(true);
        remaining = remaining.filter((r) => r.id !== s.id);
      }
    }
  }, 60_000);
  it('deterministik', () => {
    expect(buildLevel(42)).toEqual(buildLevel(42));
  });
});
